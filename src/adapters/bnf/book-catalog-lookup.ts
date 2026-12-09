import {
  CatalogLookupError,
  type BookCatalogHit,
  type BookCatalogLookup,
} from "@/application/ports/book-catalog-lookup";
import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import { isbn13ToIsbn10 } from "@/domain/isbn";

import { mapBnfRecordsToHit } from "./bnf-record-mapper";
import { readSruUnimarcRecords, SruResponseError } from "./unimarc";

const USER_AGENT = "Muni/0.1 (book catalog; +https://github.com/Kroustille/muni)";
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_API_BASE = "https://catalogue.bnf.fr/api/SRU";
/** One ISBN can match a few records (BnF + union catalogue copies); the best one comes first. */
const MAX_RECORDS = 3;

export type BnfBookCatalogLookupDeps = {
  fetch?: typeof fetch;
  apiBase?: string;
  cache?: CatalogCacheRepository;
  now?: () => Date;
  /** Per-request timeout; defaults to 8 s. */
  timeoutMs?: number;
};

/**
 * BnF catalogue (legal deposit) through its keyless SRU API: an ISBN-only secondary provider
 * for French editions Open Library does not know (many poches). Server-side only (X2).
 * UNIMARC (`unimarcXchange`) rather than Dublin Core, for structured title, role-coded
 * authors, imprint and extent.
 */
export function createBnfBookCatalogLookup(deps: BnfBookCatalogLookupDeps = {}): BookCatalogLookup {
  const fetchFn = deps.fetch ?? fetch;
  const apiBase = deps.apiBase ?? DEFAULT_API_BASE;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function searchIsbn(isbn: string): Promise<string> {
    const query = encodeURIComponent(`bib.isbn adj "${isbn}"`);
    const url =
      `${apiBase}?version=1.2&operation=searchRetrieve` +
      `&query=${query}&recordSchema=unimarcXchange&maximumRecords=${MAX_RECORDS}`;
    try {
      const response = await fetchFn(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/xml" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new CatalogLookupError(`BnF SRU request failed (${response.status}) for ${url}`);
      }
      return await response.text();
    } catch (error) {
      throw error instanceof CatalogLookupError
        ? error
        : new CatalogLookupError(`BnF SRU request failed for ${url}`, error);
    }
  }

  async function findByIsbn(isbn13: string): Promise<BookCatalogHit | null> {
    // Older records only carry the ISBN-10 the book was printed with.
    const isbn10 = isbn13ToIsbn10(isbn13);
    for (const queried of isbn10 === null ? [isbn13] : [isbn13, isbn10]) {
      const xml = await searchIsbn(queried);
      try {
        const hit = mapBnfRecordsToHit(readSruUnimarcRecords(xml), isbn13);
        if (hit !== null) return hit;
      } catch (error) {
        if (error instanceof SruResponseError) {
          throw new CatalogLookupError(error.message, error);
        }
        throw error;
      }
    }
    return null;
  }

  return {
    async lookupByIsbn(isbn: string): Promise<BookCatalogHit | null> {
      const now = deps.now?.() ?? new Date();
      if (deps.cache) {
        const cached = await deps.cache.get("bnf", isbn, now);
        if (cached !== null) return cached as BookCatalogHit;
      }

      const hit = await findByIsbn(isbn);
      // Misses are not cached: a record may be catalogued tomorrow, and a miss costs one request.
      if (hit !== null && deps.cache) {
        await deps.cache.upsert({ provider: "bnf", cacheKey: isbn, payload: hit, fetchedAt: now });
      }
      return hit;
    },

    /** ISBN-only provider: title search stays with Open Library. */
    async searchByTitle(): Promise<BookCatalogHit[]> {
      return [];
    },
  };
}
