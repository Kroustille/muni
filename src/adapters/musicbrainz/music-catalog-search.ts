import { ensureSearchResultsArray } from "@/domain/ensure-search-results-array";
import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import {
  MusicCatalogSearch,
  MusicCatalogSearchError,
  MusicArtistSearchHit,
  MusicTrackSearchHit,
} from "@/application/ports/music-catalog-search";

import { escapeLuceneQuery } from "./lucene-query";
import { createMusicBrainzFetch, fetchMusicBrainzJson } from "./musicbrainz-fetch";
import {
  mapArtistSearchResponse,
  mapRecordingSearchResponse,
  type MbArtistSearchResponse,
  type MbRecordingSearchResponse,
} from "./musicbrainz-search-mapper";

const DEFAULT_API = "https://musicbrainz.org/ws/2";
/** Most hits a search returns to callers. */
const MAX_SEARCH_RESULTS = 20;
/**
 * Recordings asked from MusicBrainz (its maximum page). Every cover of a title scores like the
 * original, in arbitrary order, so the original is often past the first 20: fetch wide, then rank.
 */
const RECORDING_FETCH_LIMIT = 100;
/** v2: artist credits joined in the right order, escaped queries, ranked recordings. */
const CACHE_KEY_VERSION = "v2";

export type MusicBrainzCatalogSearchDeps = {
  fetch?: typeof fetch;
  apiBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
  /** Per-request timeout; defaults to 8 s. */
  timeoutMs?: number;
};

type SearchSpec<Payload, Hit> = {
  entity: "artist" | "recording";
  fetchLimit: (capped: number) => number;
  map: (payload: Payload | null, capped: number) => Hit[];
};

const ARTIST_SEARCH: SearchSpec<MbArtistSearchResponse, MusicArtistSearchHit> = {
  entity: "artist",
  fetchLimit: (capped) => capped,
  map: mapArtistSearchResponse,
};

const RECORDING_SEARCH: SearchSpec<MbRecordingSearchResponse, MusicTrackSearchHit> = {
  entity: "recording",
  fetchLimit: () => RECORDING_FETCH_LIMIT,
  map: mapRecordingSearchResponse,
};

export function createMusicBrainzCatalogSearch(
  deps: MusicBrainzCatalogSearchDeps = {},
): MusicCatalogSearch {
  const apiBase = (deps.apiBase ?? DEFAULT_API).replace(/\/+$/, "");
  const mbFetch = createMusicBrainzFetch(deps.fetch ?? fetch, { timeoutMs: deps.timeoutMs });

  async function search<Payload, Hit>(
    spec: SearchSpec<Payload, Hit>,
    query: string,
    limit: number,
  ): Promise<Hit[]> {
    const trimmed = query.trim();
    if (trimmed === "") return [];
    const capped = Math.min(Math.max(1, limit), MAX_SEARCH_RESULTS);
    const now = deps.now?.() ?? new Date();
    const cacheKey = `${spec.entity}-search:${CACHE_KEY_VERSION}:${trimmed.toLowerCase()}:${capped}`;

    if (deps.cache) {
      const cached = ensureSearchResultsArray<Hit>(
        await deps.cache.get("musicbrainz", cacheKey, now),
      );
      if (cached.length > 0) return cached;
    }

    let hits: Hit[];
    try {
      const url = new URL(`${apiBase}/${spec.entity}`);
      url.searchParams.set("query", escapeLuceneQuery(trimmed));
      url.searchParams.set("fmt", "json");
      url.searchParams.set("limit", String(spec.fetchLimit(capped)));
      hits = spec.map(await fetchMusicBrainzJson<Payload | null>(mbFetch, url.toString()), capped);
    } catch (error) {
      if (error instanceof MusicCatalogSearchError) throw error;
      throw new MusicCatalogSearchError(`MusicBrainz ${spec.entity} search failed`, error);
    }

    // Empty results are not cached: a provider hiccup or format change would otherwise pin
    // "Aucun résultat" for 24 h, and a miss costs one request.
    if (deps.cache && hits.length > 0) {
      try {
        await deps.cache.upsert({
          provider: "musicbrainz",
          cacheKey,
          payload: hits,
          fetchedAt: now,
        });
      } catch {
        // Search should succeed even when cache persistence fails.
      }
    }
    return hits;
  }

  return {
    searchArtists: (query, limit = MAX_SEARCH_RESULTS) => search(ARTIST_SEARCH, query, limit),
    searchRecordings: (query, limit = MAX_SEARCH_RESULTS) => search(RECORDING_SEARCH, query, limit),
  };
}
