import type { CoverImageType } from "@/domain/cover-image";
import {
  coverCacheKey,
  type BookCoverKey,
  type CoverKey,
  type MovieCoverKey,
} from "@/domain/cover-key";

import {
  CoverUpstreamError,
  type BookCoverFetcher,
  type CoverImage,
  type MoviePosterFetcher,
} from "../ports/cover-fetchers";
import type { CoverCacheEntry, CoverStore } from "../ports/cover-store";
import type { MissBudget } from "./miss-budget";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** `ok` rows younger than this are served as is; older ones are refreshed on access. */
export const COVER_FRESH_MS = 90 * DAY_MS;
/** `none` rows ("the provider has no cover") are trusted this long. */
export const COVER_NONE_TTL_MS = 7 * DAY_MS;
/** `last_access_at` is written at most this often per key. */
export const COVER_TOUCH_INTERVAL_MS = HOUR_MS;
/** Default size cap of `cover_cache` (config `COVER_CACHE_MAX_BYTES`). */
export const DEFAULT_COVER_CACHE_MAX_BYTES = 512 * 1024 * 1024;

export type CoverResult =
  | {
      readonly status: "ok";
      readonly contentType: CoverImageType;
      readonly bytes: Uint8Array;
      /** SHA-256 hex of `bytes`. */
      readonly etag: string;
    }
  /** The provider has no cover for this key (404). */
  | { readonly status: "none" }
  /** Cache miss while the user's miss budget is spent (429). */
  | { readonly status: "rate_limited" }
  /** Upstream error, timeout, oversize or invalid image; not cached (502). */
  | { readonly status: "provider_error" };

export type ResolveCover = (key: CoverKey, userId: string) => Promise<CoverResult>;

export type ResolveCoverDeps = {
  store: CoverStore;
  books: BookCoverFetcher;
  movies: MoviePosterFetcher;
  missBudget: MissBudget;
  /** SHA-256 hex digest (the ETag). */
  hash: (bytes: Uint8Array) => string | Promise<string>;
  now: () => Date;
  /** `cover_cache` size cap; 512 MB by default. */
  maxCacheBytes?: number;
};

/**
 * Runs upstream steps in order. A failing step is skipped; the failure only surfaces when no
 * later step finds an image, so a "none" is never reported (nor cached) because of an error.
 */
function createChain() {
  let failure: CoverUpstreamError | null = null;
  return {
    async step<T>(run: () => Promise<T>): Promise<T | undefined> {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof CoverUpstreamError)) throw error;
        failure ??= error;
        return undefined;
      }
    },
    /** Image found, or null when the provider has none; throws when a step failed. */
    finish(image: CoverImage | null): CoverImage | null {
      if (image === null && failure !== null) throw failure;
      return image;
    },
  };
}

/** Book: `olcover` → ISBN edition's first cover → work's first cover. */
async function resolveBookImage(
  books: BookCoverFetcher,
  key: BookCoverKey,
): Promise<CoverImage | null> {
  const chain = createChain();
  const tried = new Set<number>();
  const coverIds: (() => Promise<number | undefined>)[] = [
    async () => key.olcover,
    async () => (key.isbn ? (await books.coverIdsForIsbn(key.isbn))[0] : undefined),
    async () => (key.work ? (await books.coverIdsForWork(key.work))[0] : undefined),
  ];
  for (const nextId of coverIds) {
    const coverId = await chain.step(nextId);
    if (coverId === undefined || tried.has(coverId)) continue;
    tried.add(coverId);
    const image = await chain.step(() => books.coverImage(coverId, key.size));
    if (image) return image;
  }
  return chain.finish(null);
}

/** Movie: entity by `qid`, else by IMDb id; its P3383 poster, else its P18 image. */
async function resolveMovieImage(
  movies: MoviePosterFetcher,
  key: MovieCoverKey,
): Promise<CoverImage | null> {
  const chain = createChain();
  const triedEntities = new Set<string>();
  const triedFiles = new Set<string>();
  const entityIds: (() => Promise<string | null | undefined>)[] = [
    async () => key.qid,
    async () => (key.imdb ? movies.wikidataIdForImdb(key.imdb) : undefined),
  ];
  for (const nextId of entityIds) {
    const wikidataId = await chain.step(nextId);
    if (!wikidataId || triedEntities.has(wikidataId)) continue;
    triedEntities.add(wikidataId);
    const files = await chain.step(() => movies.posterFiles(wikidataId));
    for (const file of [files?.poster, files?.image]) {
      if (!file || triedFiles.has(file)) continue;
      triedFiles.add(file);
      const image = await chain.step(() => movies.posterImage(file, key.size));
      if (image) return image;
    }
  }
  return chain.finish(null);
}

function okResult(entry: Extract<CoverCacheEntry, { status: "ok" }>): CoverResult {
  return { status: "ok", contentType: entry.contentType, bytes: entry.bytes, etag: entry.etag };
}

const NONE: CoverResult = { status: "none" };

/**
 * Cover resolution with the server cache policy (contracts/covers-api.md): fresh `ok` rows
 * (< 90 days) and `none` rows (< 7 days) are served from `cover_cache`; stale `ok` rows are
 * refreshed and still served when the refresh fails; upstream failures are never cached.
 * Misses spend the user's miss budget (hits never do) and concurrent misses for the same
 * canonical key share one upstream resolution.
 */
export function createResolveCover(deps: ResolveCoverDeps): ResolveCover {
  const { store } = deps;
  const maxCacheBytes = deps.maxCacheBytes ?? DEFAULT_COVER_CACHE_MAX_BYTES;
  const inFlight = new Map<string, Promise<CoverResult | null>>();

  async function fetchAndStore(key: CoverKey, cacheKey: string): Promise<CoverResult | null> {
    let image: CoverImage | null;
    try {
      image =
        key.kind === "book"
          ? await resolveBookImage(deps.books, key)
          : await resolveMovieImage(deps.movies, key);
    } catch (error) {
      if (error instanceof CoverUpstreamError) return null;
      throw error;
    }
    const at = deps.now();
    if (image === null) {
      await store.put({ cacheKey, status: "none", fetchedAt: at, lastAccessAt: at });
      return NONE;
    }
    const etag = await deps.hash(image.bytes);
    await store.put({
      cacheKey,
      status: "ok",
      contentType: image.contentType,
      bytes: image.bytes,
      etag,
      fetchedAt: at,
      lastAccessAt: at,
    });
    await store.evictToFit(maxCacheBytes);
    return { status: "ok", contentType: image.contentType, bytes: image.bytes, etag };
  }

  /** Joins a running resolution, or starts one when the budget allows; null = upstream error. */
  function resolveUpstream(
    key: CoverKey,
    cacheKey: string,
    userId: string,
  ): Promise<CoverResult | null> | "rate_limited" {
    const running = inFlight.get(cacheKey);
    if (running) return running;
    if (!deps.missBudget.tryConsume(userId)) return "rate_limited";
    const pending = fetchAndStore(key, cacheKey).finally(() => inFlight.delete(cacheKey));
    inFlight.set(cacheKey, pending);
    return pending;
  }

  async function touchIfDue(entry: CoverCacheEntry, now: Date): Promise<void> {
    if (now.getTime() - entry.lastAccessAt.getTime() < COVER_TOUCH_INTERVAL_MS) return;
    try {
      await store.touch(entry.cacheKey, now);
    } catch {
      // The access time only orders evictions: never fail a cover over it.
    }
  }

  return async (key, userId) => {
    const cacheKey = coverCacheKey(key);
    const now = deps.now();
    const entry = await store.get(cacheKey);
    if (entry !== null) {
      const age = now.getTime() - entry.fetchedAt.getTime();
      const fresh = age < (entry.status === "ok" ? COVER_FRESH_MS : COVER_NONE_TTL_MS);
      if (fresh) {
        await touchIfDue(entry, now);
        return entry.status === "ok" ? okResult(entry) : NONE;
      }
      if (entry.status === "ok") {
        // Stale: refresh, but a hit is never limited and a failed refresh serves the old bytes.
        const upstream = resolveUpstream(key, cacheKey, userId);
        const refreshed = upstream === "rate_limited" ? null : await upstream;
        if (refreshed !== null) return refreshed;
        await touchIfDue(entry, now);
        return okResult(entry);
      }
    }
    const upstream = resolveUpstream(key, cacheKey, userId);
    if (upstream === "rate_limited") return { status: "rate_limited" };
    return (await upstream) ?? { status: "provider_error" };
  };
}
