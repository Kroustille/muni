import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import {
  CoverUpstreamError,
  toCoverImage,
  type BookCoverFetcher,
} from "@/application/ports/cover-fetchers";
import type { CoverSize } from "@/domain/cover-key";
import { isbn13ToIsbn10 } from "@/domain/isbn";

/** Same generic identifier as the Open Library catalog adapter (no user data). */
const USER_AGENT = "Muni/0.1 (book catalog; +https://github.com/Kroustille/muni)";
const CACHE_PROVIDER = "openlibrary-cover";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Cover ids found: kept 30 days (the provider TTL). Nothing found: 7 days. */
const FOUND_TTL_MS = 30 * DAY_MS;
const EMPTY_TTL_MS = 7 * DAY_MS;
/** Open Library image sizes: M (~180 px wide) for `s`, L for `m`. */
const IMAGE_SIZE: Record<CoverSize, "M" | "L"> = { s: "M", m: "L" };

export type OpenLibraryCoverFetcherDeps = {
  /** The guarded fetch (allowlist, timeout, body cap, concurrency) built by composition. */
  fetch: typeof fetch;
  apiBase?: string;
  coversBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
};

type CoverIdsCacheEntry = { coverIds: number[]; expiresAt: string };

function readCoverIds(document: unknown): number[] {
  const covers = (document as { covers?: unknown } | null)?.covers;
  if (!Array.isArray(covers)) return [];
  return covers.filter(
    (id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0,
  );
}

function readCachedIds(cached: unknown, now: Date): number[] | null {
  if (cached === null || typeof cached !== "object") return null;
  const entry = cached as Partial<CoverIdsCacheEntry>;
  if (!Array.isArray(entry.coverIds) || typeof entry.expiresAt !== "string") return null;
  if (Date.parse(entry.expiresAt) <= now.getTime()) return null;
  return readCoverIds({ covers: entry.coverIds });
}

/**
 * Open Library covers (contracts/covers-api.md § Resolution, Book). Cover ids come from the
 * edition (`/isbn/{isbn}.json`) or work (`/works/{id}.json`) documents, cached in
 * `catalog_cache`; images are always fetched by cover id (`/b/id/{id}-M.jpg`), which Open
 * Library does not rate-limit per IP the way it limits ISBN image URLs.
 */
export function createOpenLibraryCoverFetcher(deps: OpenLibraryCoverFetcherDeps): BookCoverFetcher {
  const fetchFn = deps.fetch;
  const apiBase = deps.apiBase ?? "https://openlibrary.org";
  const coversBase = deps.coversBase ?? "https://covers.openlibrary.org";
  const now = () => deps.now?.() ?? new Date();

  /** JSON document, or null on 404. */
  async function getJson(url: string): Promise<unknown | null> {
    const response = await fetchFn(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new CoverUpstreamError(`Open Library request failed (${response.status})`);
    }
    try {
      return (await response.json()) as unknown;
    } catch (error) {
      throw new CoverUpstreamError("Open Library returned invalid JSON", error);
    }
  }

  async function cachedCoverIds(
    cacheKey: string,
    lookup: () => Promise<number[]>,
  ): Promise<number[]> {
    const at = now();
    if (deps.cache) {
      const cached = readCachedIds(await deps.cache.get(CACHE_PROVIDER, cacheKey, at), at);
      if (cached !== null) return cached;
    }
    const coverIds = await lookup();
    if (deps.cache) {
      const ttl = coverIds.length > 0 ? FOUND_TTL_MS : EMPTY_TTL_MS;
      const payload: CoverIdsCacheEntry = {
        coverIds,
        expiresAt: new Date(at.getTime() + ttl).toISOString(),
      };
      await deps.cache.upsert({ provider: CACHE_PROVIDER, cacheKey, payload, fetchedAt: at });
    }
    return coverIds;
  }

  async function editionCoverIds(isbn: string): Promise<number[]> {
    const edition = await getJson(`${apiBase}/isbn/${encodeURIComponent(isbn)}.json`);
    if (edition !== null) return readCoverIds(edition);
    // Some editions are only indexed by their ISBN-10.
    const isbn10 = isbn13ToIsbn10(isbn);
    if (isbn10 === null || isbn10 === isbn) return [];
    return readCoverIds(await getJson(`${apiBase}/isbn/${encodeURIComponent(isbn10)}.json`));
  }

  return {
    coverIdsForIsbn(isbn) {
      return cachedCoverIds(`isbn:${isbn}`, () => editionCoverIds(isbn));
    },

    coverIdsForWork(workId) {
      return cachedCoverIds(`work:${workId}`, async () =>
        readCoverIds(await getJson(`${apiBase}/works/${encodeURIComponent(workId)}.json`)),
      );
    },

    async coverImage(coverId, size) {
      const url = `${coversBase}/b/id/${coverId}-${IMAGE_SIZE[size]}.jpg?default=false`;
      const response = await fetchFn(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "image/jpeg,image/png,image/webp" },
      });
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new CoverUpstreamError(`Open Library cover request failed (${response.status})`);
      }
      return toCoverImage(new Uint8Array(await response.arrayBuffer()));
    },
  };
}
