import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import {
  CoverUpstreamError,
  toCoverImage,
  type MoviePosterFetcher,
  type PosterFiles,
} from "@/application/ports/cover-fetchers";
import type { CoverSize } from "@/domain/cover-key";

/** Same generic identifier as the Wikidata catalog adapter (no user data). */
const USER_AGENT = "Muni/0.1 (movie catalog; +https://github.com/Kroustille/muni)";
const CACHE_PROVIDER = "wikidata-poster";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Something found: kept 30 days (the provider TTL). Nothing found: 7 days. */
const FOUND_TTL_MS = 30 * DAY_MS;
const EMPTY_TTL_MS = 7 * DAY_MS;
/** Commons thumbnail widths: `s` for rows and results, `m` for the detail hero. */
const THUMB_WIDTH: Record<CoverSize, number> = { s: 180, m: 360 };
const ENTITY_ID_PATTERN = /^Q\d+$/;
/** Commons renders GIF thumbnails as GIF, which covers refuse: treat them as absent. */
const REFUSED_FILE_PATTERN = /\.gif$/i;

export type WikidataPosterFetcherDeps = {
  /** The guarded fetch (allowlist, timeout, body cap, concurrency) built by composition. */
  fetch: typeof fetch;
  apiBase?: string;
  commonsBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
};

type WikidataClaim = {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
};

type ClaimsResponse = { claims?: Record<string, WikidataClaim[]> };

type Cached<T> = { value: T; expiresAt: string };

/** The best ranked string value: preferred claims first, deprecated ones never. */
function readFileClaim(claims: WikidataClaim[] | undefined): string | null {
  const active = (claims ?? []).filter((claim) => claim.rank !== "deprecated");
  const ordered = [
    ...active.filter((claim) => claim.rank === "preferred"),
    ...active.filter((claim) => claim.rank !== "preferred"),
  ];
  for (const claim of ordered) {
    const value = claim.mainsnak?.datavalue?.value;
    if (typeof value === "string" && value.trim() !== "" && !REFUSED_FILE_PATTERN.test(value)) {
      return value.trim();
    }
  }
  return null;
}

function buildUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.toString();
}

/** Commons `Special:FilePath` URL of a thumbnail (redirects to the Wikimedia thumb host). */
export function commonsFilePathUrl(commonsBase: string, fileName: string, width: number): string {
  const encoded = encodeURIComponent(fileName.trim().replace(/ /g, "_"));
  return `${commonsBase}/wiki/Special:FilePath/${encoded}?width=${width}`;
}

/**
 * Wikidata / Commons posters (contracts/covers-api.md § Resolution, Movie): the entity's
 * P3383 (film poster) and P18 (image) claims, read with `wbgetclaims` (a few hundred bytes
 * instead of the whole entity), and the IMDb → entity search, all cached in `catalog_cache`.
 * Images are Commons thumbnails, fetched through `Special:FilePath`.
 */
export function createWikidataPosterFetcher(deps: WikidataPosterFetcherDeps): MoviePosterFetcher {
  const fetchFn = deps.fetch;
  const apiBase = deps.apiBase ?? "https://www.wikidata.org/w/api.php";
  const commonsBase = deps.commonsBase ?? "https://commons.wikimedia.org";
  const now = () => deps.now?.() ?? new Date();

  /** MediaWiki API document; HTTP errors throw, API errors are returned in the body. */
  async function getApi<T>(params: Record<string, string>): Promise<T> {
    const response = await fetchFn(buildUrl(apiBase, { ...params, format: "json" }), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!response.ok) {
      throw new CoverUpstreamError(`Wikidata request failed (${response.status})`);
    }
    try {
      return (await response.json()) as T;
    } catch (error) {
      throw new CoverUpstreamError("Wikidata returned invalid JSON", error);
    }
  }

  async function cached<T>(
    cacheKey: string,
    lookup: () => Promise<T>,
    found: (value: T) => boolean,
  ): Promise<T> {
    const at = now();
    if (deps.cache) {
      const entry = (await deps.cache.get(CACHE_PROVIDER, cacheKey, at)) as Cached<T> | null;
      if (
        entry !== null &&
        typeof entry === "object" &&
        "value" in entry &&
        typeof entry.expiresAt === "string" &&
        Date.parse(entry.expiresAt) > at.getTime()
      ) {
        return entry.value;
      }
    }
    const value = await lookup();
    if (deps.cache) {
      const ttl = found(value) ? FOUND_TTL_MS : EMPTY_TTL_MS;
      const payload: Cached<T> = { value, expiresAt: new Date(at.getTime() + ttl).toISOString() };
      await deps.cache.upsert({ provider: CACHE_PROVIDER, cacheKey, payload, fetchedAt: at });
    }
    return value;
  }

  async function fileClaim(wikidataId: string, property: "P3383" | "P18"): Promise<string | null> {
    const body = await getApi<ClaimsResponse & { error?: { code?: string } }>({
      action: "wbgetclaims",
      entity: wikidataId,
      property,
    });
    if (body.error) {
      // An unknown or deleted entity has no poster; any other API error is a failure.
      if (body.error.code === "no-such-entity") return null;
      throw new CoverUpstreamError(`Wikidata API error (${String(body.error.code)})`);
    }
    return readFileClaim(body.claims?.[property]);
  }

  return {
    posterFiles(wikidataId) {
      return cached<PosterFiles>(
        `files:${wikidataId}`,
        async () => {
          const [poster, image] = await Promise.all([
            fileClaim(wikidataId, "P3383"),
            fileClaim(wikidataId, "P18"),
          ]);
          return { poster, image };
        },
        (files) => files.poster !== null || files.image !== null,
      );
    },

    wikidataIdForImdb(imdbId) {
      return cached<string | null>(
        `imdb:${imdbId}`,
        async () => {
          const body = await getApi<{
            query?: { search?: { title?: unknown }[] };
            error?: { code?: string };
          }>({
            action: "query",
            list: "search",
            srsearch: `haswbstatement:P345=${imdbId}`,
            srlimit: "1",
            srprop: "",
          });
          if (body.error) {
            throw new CoverUpstreamError(`Wikidata API error (${String(body.error.code)})`);
          }
          const title = body.query?.search?.[0]?.title;
          return typeof title === "string" && ENTITY_ID_PATTERN.test(title) ? title : null;
        },
        (wikidataId) => wikidataId !== null,
      );
    },

    async posterImage(fileName, size) {
      const response = await fetchFn(commonsFilePathUrl(commonsBase, fileName, THUMB_WIDTH[size]), {
        headers: { "User-Agent": USER_AGENT, Accept: "image/jpeg,image/png,image/webp" },
      });
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new CoverUpstreamError(`Commons file request failed (${response.status})`);
      }
      return toCoverImage(new Uint8Array(await response.arrayBuffer()));
    },
  };
}
