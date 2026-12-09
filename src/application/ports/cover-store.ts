import type { CoverImageType } from "@/domain/cover-image";

/**
 * Server cover cache (`cover_cache`, contracts/covers-api.md § Server cache). Rows hold
 * public catalog images keyed by public identifiers: not per user, no user id anywhere.
 */
export type CoverCacheEntry =
  | {
      readonly cacheKey: string;
      readonly status: "ok";
      readonly contentType: CoverImageType;
      readonly bytes: Uint8Array;
      /** SHA-256 hex of `bytes`. */
      readonly etag: string;
      readonly fetchedAt: Date;
      readonly lastAccessAt: Date;
    }
  | {
      readonly cacheKey: string;
      /** The provider has no cover for this key. */
      readonly status: "none";
      readonly fetchedAt: Date;
      readonly lastAccessAt: Date;
    };

/** After an eviction the cache holds at most this share of its size cap. */
export const COVER_CACHE_EVICTION_TARGET_RATIO = 0.9;

export interface CoverStore {
  get(cacheKey: string): Promise<CoverCacheEntry | null>;
  /** Inserts or replaces the row with this cache key. */
  put(entry: CoverCacheEntry): Promise<void>;
  /** Records an access (eviction order). */
  touch(cacheKey: string, at: Date): Promise<void>;
  /**
   * When the rows hold more than `maxBytes`, deletes the least recently accessed ones until
   * they hold at most {@link COVER_CACHE_EVICTION_TARGET_RATIO} of `maxBytes`.
   */
  evictToFit(maxBytes: number): Promise<void>;
}
