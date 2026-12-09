import type { CatalogCacheProvider } from "./catalog-cache-repository";

/** Open Library catalog cache TTL (research.md §6, X4). */
export const CATALOG_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Providers kept longer than the default day: the cover lookups (016 US5) cache the cover
 * ids and poster file names behind `cover_cache` for 30 days (empty results expire after
 * 7 days through the payload's own `expiresAt`, see the cover fetchers).
 */
const TTL_MS_BY_PROVIDER: Partial<Record<CatalogCacheProvider, number>> = {
  "openlibrary-cover": 30 * CATALOG_CACHE_TTL_MS,
  "wikidata-poster": 30 * CATALOG_CACHE_TTL_MS,
};

export function catalogCacheTtlMs(provider?: CatalogCacheProvider): number {
  return (provider && TTL_MS_BY_PROVIDER[provider]) ?? CATALOG_CACHE_TTL_MS;
}

/** True when `fetchedAt` is still within the provider's catalog cache TTL at `now`. */
export function isCatalogCacheFresh(
  fetchedAt: Date,
  now: Date,
  provider?: CatalogCacheProvider,
): boolean {
  return now.getTime() - fetchedAt.getTime() < catalogCacheTtlMs(provider);
}
