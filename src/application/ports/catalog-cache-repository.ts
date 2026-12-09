export type CatalogCacheProvider =
  | "open_library"
  | "wikidata"
  | "musicbrainz"
  | "movie_streaming"
  | "bnf"
  /** Open Library cover ids by ISBN / work (016 covers). */
  | "openlibrary-cover"
  /** Wikidata poster file names and IMDb → entity ids (016 covers). */
  | "wikidata-poster";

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
