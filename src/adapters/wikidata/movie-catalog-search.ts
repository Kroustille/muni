import { ensureSearchResultsArray } from "@/domain/ensure-search-results-array";
import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import {
  MovieCatalogSearch,
  MovieCatalogDetail,
  MovieCatalogSearchError,
  MovieSearchHit,
} from "@/application/ports/movie-catalog-search";

import {
  collectDetailPersonIds,
  mapEntitiesResponseToHits,
  mapEntityToMovieDetail,
  mapFullTextSearchResponseIds,
  mapSearchResponseIds,
  readEntityFromResponse,
  WIKIDATA_FILM_CLASS_QIDS,
  WIKIDATA_LABEL_LANGUAGES,
  WIKIDATA_SERIES_CLASS_QIDS,
  type WikidataEntitiesResponse,
  type WikidataFullTextSearchResponse,
  type WikidataSearchResponse,
} from "./wikidata-movie-mapper";

const DEFAULT_API = "https://www.wikidata.org/w/api.php";
const USER_AGENT = "Muni/0.1 (movie catalog; +https://github.com/Kroustille/muni)";
const DEFAULT_TIMEOUT_MS = 8000;
/** Most hits a title search returns to callers. */
const MAX_SEARCH_RESULTS = 20;
/** Label matches requested: most are not films or series (people, places, songs). */
const ENTITY_SEARCH_LIMIT = 50;
/** Full-text matches requested: already restricted to film and series classes. */
const FULL_TEXT_SEARCH_LIMIT = 20;
const MAX_FULL_TEXT_QUERY_LENGTH = 200;
const MAX_ENTITY_IDS_PER_REQUEST = 50;
const LABEL_LANGUAGES = WIKIDATA_LABEL_LANGUAGES.join("|");

/**
 * Bump when cached payloads change meaning, so stale entries are skipped instead of
 * migrated. v2: v1 searches dropped every film labelled only in "mul" (La La Land,
 * Oppenheimer) or typed with a film subclass, and cached those empty lists for 24 h;
 * v1 details never carried director or cast.
 */
const SEARCH_CACHE_NAMESPACE = "search:v2";
const ENTITY_CACHE_NAMESPACE = "entity:v2";

export type WikidataMovieCatalogSearchDeps = {
  fetch?: typeof fetch;
  apiBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
  /** Per-request timeout; defaults to 8 s. */
  timeoutMs?: number;
};

function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

function searchCacheKey(query: string, limit: number): string {
  return `${SEARCH_CACHE_NAMESPACE}:${normalizeQuery(query)}:${limit}`;
}

function entityCacheKey(wikidataId: string): string {
  return `${ENTITY_CACHE_NAMESPACE}:${wikidataId}`;
}

/** GET a MediaWiki API document; HTTP, network, timeout and API errors all throw. */
async function fetchJson<T>(fetchFn: typeof fetch, url: string, timeoutMs: number): Promise<T> {
  let body: unknown;
  try {
    const response = await fetchFn(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new MovieCatalogSearchError(`Wikidata request failed (${response.status})`);
    }
    body = await response.json();
  } catch (error) {
    throw error instanceof MovieCatalogSearchError
      ? error
      : new MovieCatalogSearchError("Wikidata request failed", error);
  }
  // The API reports bad requests and throttling as HTTP 200 with an `error` member.
  if (body !== null && typeof body === "object" && "error" in body) {
    const code = (body as { error?: { code?: unknown } }).error?.code;
    throw new MovieCatalogSearchError(`Wikidata API error (${String(code ?? "unknown")})`);
  }
  return body as T;
}

function buildUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** French-first wbsearchentities params: label and alias prefix matches (exported for tests). */
export function buildWikidataEntitySearchParams(
  query: string,
  limit: number,
): Record<string, string> {
  return {
    action: "wbsearchentities",
    search: query,
    language: "fr",
    uselang: "fr",
    format: "json",
    type: "item",
    limit: String(Math.min(Math.max(1, limit), ENTITY_SEARCH_LIMIT)),
    origin: "*",
  };
}

/** Query words without CirrusSearch syntax (quotes, wildcards, negation, keywords). */
function fullTextSearchWords(query: string): string {
  return query
    .replace(/[^\p{L}\p{N}'’\s-]/gu, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FULL_TEXT_QUERY_LENGTH)
    .trim();
}

/**
 * Full-text search restricted to film and series classes (exported for tests). Unlike
 * wbsearchentities it ignores punctuation and word order: "Dune deuxième partie" finds
 * "Dune : Deuxième partie".
 */
export function buildWikidataFullTextSearchParams(
  query: string,
  limit: number,
): Record<string, string> {
  const classes = [...WIKIDATA_FILM_CLASS_QIDS, ...WIKIDATA_SERIES_CLASS_QIDS]
    .map((qid) => `P31=${qid}`)
    .join("|");
  return {
    action: "query",
    list: "search",
    srsearch: `${fullTextSearchWords(query)} haswbstatement:${classes}`,
    srnamespace: "0",
    srlimit: String(limit),
    srprop: "",
    uselang: "fr",
    format: "json",
    origin: "*",
  };
}

/** French-first entity fetch params; "mul" holds titles shared by all languages (exported for tests). */
export function buildWikidataGetEntitiesParams(ids: string[]): Record<string, string> {
  return {
    action: "wbgetentities",
    ids: ids.join("|"),
    props: "labels|descriptions|claims",
    languages: LABEL_LANGUAGES,
    uselang: "fr",
    format: "json",
    origin: "*",
  };
}

function buildWikidataLabelsParams(ids: string[]): Record<string, string> {
  return {
    action: "wbgetentities",
    ids: ids.join("|"),
    props: "labels",
    languages: LABEL_LANGUAGES,
    uselang: "fr",
    format: "json",
    origin: "*",
  };
}

function chunkIds(ids: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    chunks.push(ids.slice(index, index + size));
  }
  return chunks;
}

export function createWikidataMovieCatalogSearch(
  deps: WikidataMovieCatalogSearchDeps = {},
): MovieCatalogSearch {
  const fetchFn = deps.fetch ?? fetch;
  const apiBase = deps.apiBase ?? DEFAULT_API;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  function get<T>(params: Record<string, string>): Promise<T> {
    return fetchJson<T>(fetchFn, buildUrl(apiBase, params), timeoutMs);
  }

  async function searchLabelIds(query: string): Promise<string[]> {
    const payload = await get<WikidataSearchResponse>(
      buildWikidataEntitySearchParams(query, ENTITY_SEARCH_LIMIT),
    );
    return mapSearchResponseIds(payload);
  }

  async function searchFullTextIds(query: string): Promise<string[]> {
    if (fullTextSearchWords(query) === "") return [];
    const payload = await get<WikidataFullTextSearchResponse>(
      buildWikidataFullTextSearchParams(query, FULL_TEXT_SEARCH_LIMIT),
    );
    return mapFullTextSearchResponseIds(payload);
  }

  /** Maps ids in order, dropping non-films; the limit applies after filtering. */
  async function mapIdsToHits(ids: string[], limit: number): Promise<MovieSearchHit[]> {
    const hits: MovieSearchHit[] = [];
    for (const chunk of chunkIds(ids, MAX_ENTITY_IDS_PER_REQUEST)) {
      const payload = await get<WikidataEntitiesResponse>(buildWikidataGetEntitiesParams(chunk));
      for (const hit of mapEntitiesResponseToHits(payload, chunk)) {
        hits.push(hit);
        if (hits.length >= limit) return hits;
      }
    }
    return hits;
  }

  return {
    async searchByTitle(query: string, limit = MAX_SEARCH_RESULTS): Promise<MovieSearchHit[]> {
      const trimmed = query.trim();
      if (trimmed === "") return [];
      const capped = Math.min(Math.max(1, limit), MAX_SEARCH_RESULTS);
      const now = deps.now?.() ?? new Date();
      const cacheKey = searchCacheKey(trimmed, capped);

      if (deps.cache) {
        const cachedHits = ensureSearchResultsArray<MovieSearchHit>(
          await deps.cache.get("wikidata", cacheKey, now),
        );
        if (cachedHits.length > 0) return cachedHits;
      }

      let hits: MovieSearchHit[];
      let complete: boolean;
      try {
        // Each search is best effort while the other one finds something.
        const [labelSearch, fullTextSearch] = await Promise.allSettled([
          searchLabelIds(trimmed),
          searchFullTextIds(trimmed),
        ]);
        const labelIds = labelSearch.status === "fulfilled" ? labelSearch.value : [];
        const fullTextIds = fullTextSearch.status === "fulfilled" ? fullTextSearch.value : [];
        if (labelSearch.status === "rejected" && fullTextIds.length === 0) {
          throw labelSearch.reason;
        }
        complete = labelSearch.status === "fulfilled" && fullTextSearch.status === "fulfilled";
        // Label matches keep wbsearchentities' ranking; full-text matches follow.
        const ids = [...new Set([...labelIds, ...fullTextIds])];
        hits = ids.length === 0 ? [] : await mapIdsToHits(ids, capped);
      } catch (error) {
        throw error instanceof MovieCatalogSearchError
          ? error
          : new MovieCatalogSearchError("Wikidata search failed", error);
      }

      // An empty or partial list must not hide the full one for 24 h.
      if (deps.cache && hits.length > 0 && complete) {
        await deps.cache.upsert({
          provider: "wikidata",
          cacheKey,
          payload: hits,
          fetchedAt: now,
        });
      }

      return hits;
    },

    async getDetail(wikidataId: string): Promise<MovieCatalogDetail | null> {
      const id = wikidataId.trim();
      if (!/^Q\d+$/.test(id)) return null;
      const now = deps.now?.() ?? new Date();
      const cacheKey = entityCacheKey(id);

      if (deps.cache) {
        const cached = await deps.cache.get("wikidata", cacheKey, now);
        if (cached !== null) {
          return cached as MovieCatalogDetail;
        }
      }

      const response = await get<WikidataEntitiesResponse>(buildWikidataGetEntitiesParams([id]));
      const entity = readEntityFromResponse(response, id);
      if (entity === null || mapEntityToMovieDetail(entity, id) === null) return null;

      // The film's response holds only ids for its director and cast: fetch their names.
      // Best effort: without them the detail is still useful, but is not cached.
      const personIds = collectDetailPersonIds(entity);
      let people: WikidataEntitiesResponse = { entities: {} };
      let complete = true;
      if (personIds.length > 0) {
        try {
          people = await get<WikidataEntitiesResponse>(buildWikidataLabelsParams(personIds));
        } catch {
          complete = false;
        }
      }

      const detail = mapEntityToMovieDetail(entity, id, people);
      if (detail !== null && deps.cache && complete) {
        await deps.cache.upsert({
          provider: "wikidata",
          cacheKey,
          payload: detail,
          fetchedAt: now,
        });
      }
      return detail;
    },
  };
}
