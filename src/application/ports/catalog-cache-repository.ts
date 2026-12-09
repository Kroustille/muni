export type CatalogCacheProvider =
  | "open_library"
  | "wikidata"
  | "musicbrainz"
  | "movie_streaming"
  | "bnf";

export interface CatalogCacheRecord {
  provider: CatalogCacheProvider;
  cacheKey: string;
  payload: unknown;
  fetchedAt: Date;
}

export interface CatalogCacheRepository {
  /** Returns a fresh cached payload or null when missing or expired. */
  get(
    provider: CatalogCacheProvider,
    cacheKey: string,
    now: Date,
  ): Promise<unknown | null>;

  upsert(record: CatalogCacheRecord): Promise<void>;
}
