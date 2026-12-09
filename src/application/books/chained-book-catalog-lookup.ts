import {
  CatalogLookupError,
  type BookCatalogHit,
  type BookCatalogLookup,
} from "@/application/ports/book-catalog-lookup";

export type ChainedBookCatalogLookupDeps = {
  primary: BookCatalogLookup;
  fallback?: BookCatalogLookup;
};

export function createChainedBookCatalogLookup(
  deps: ChainedBookCatalogLookupDeps,
): BookCatalogLookup {
  return {
    /**
     * The fallback is asked when the primary does not know the ISBN or fails with a
     * CatalogLookupError. "Not found" (null) is only reported when both answered "not found";
     * when one failed and neither found the book, the error surfaces (the first one if both
     * failed), so the user is offered a retry rather than told the book does not exist.
     */
    async lookupByIsbn(isbn: string): Promise<BookCatalogHit | null> {
      const { fallback } = deps;
      if (!fallback) return deps.primary.lookupByIsbn(isbn);

      let primaryError: CatalogLookupError | null = null;
      try {
        const primaryHit = await deps.primary.lookupByIsbn(isbn);
        if (primaryHit !== null) return primaryHit;
      } catch (error) {
        if (!(error instanceof CatalogLookupError)) throw error;
        primaryError = error;
      }

      let fallbackHit: BookCatalogHit | null;
      try {
        fallbackHit = await fallback.lookupByIsbn(isbn);
      } catch (error) {
        throw primaryError ?? error;
      }
      if (fallbackHit !== null) return fallbackHit;
      if (primaryError !== null) throw primaryError;
      return null;
    },

    /** Primary errors propagate; the fallback is only asked when the primary finds nothing. */
    async searchByTitle(query: string, limit?: number): Promise<BookCatalogHit[]> {
      const primaryHits = await deps.primary.searchByTitle(query, limit);
      if (primaryHits.length > 0) return primaryHits;
      if (deps.fallback) {
        return deps.fallback.searchByTitle(query, limit);
      }
      return [];
    },
  };
}
