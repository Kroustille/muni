import { isValidIsbn, normalizeIsbn } from "@/domain/isbn";
import { normalizeText } from "@/domain/text";

/**
 * Title search text as the user typed it, minus stray whitespace, with the typographic
 * apostrophe (’) typed as a plain one. Leading articles stay: stripping them never helped
 * and made Open Library rank the right work lower or miss it (« Les Possibles »).
 */
export function prepareBookCatalogTitleSearchQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").replace(/’/g, "'");
}

export type ParsedBookCatalogSearchQuery =
  | { kind: "isbn"; isbn: string }
  | { kind: "title"; searchText: string };

export function parseBookCatalogSearchQuery(raw: string): ParsedBookCatalogSearchQuery {
  const trimmed = raw.trim();
  if (isValidIsbn(trimmed)) {
    return { kind: "isbn", isbn: normalizeIsbn(trimmed) };
  }
  return { kind: "title", searchText: prepareBookCatalogTitleSearchQuery(trimmed) };
}

/**
 * Bump when the cached search payload changes meaning, so stale entries are skipped
 * instead of migrated. v2: v1 entries hold empty lists cached while Open Library
 * search.json silently stopped returning `isbn` without `fields=`. v3: hits show the best
 * French edition's title and ISBN, and queries keep their leading article.
 */
const SEARCH_CACHE_NAMESPACE = "search:v3";

/** Cache key for a title search: accent-, case-, whitespace- and apostrophe-insensitive. */
export function bookCatalogSearchCacheKey(searchText: string, limit: number): string {
  const normalized = normalizeText(prepareBookCatalogTitleSearchQuery(searchText));
  return `${SEARCH_CACHE_NAMESPACE}:${normalized}:${limit}`;
}
