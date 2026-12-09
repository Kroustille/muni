import { pickPreferredIsbn } from "@/domain/isbn";
import { normalizeOpenLibraryWorkKey } from "@/domain/open-library-work";
import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";

export type OpenLibrarySearchDoc = {
  /** Work key, e.g. `/works/OL45804W`. */
  key?: string;
  title?: string;
  author_name?: string[];
  isbn?: string[];
  first_publish_year?: number;
  publisher?: string[];
};

/**
 * Fields to request from search.json via `fields=`. Open Library omits `isbn` and
 * `publisher` from its default doc shape, and every doc without an ISBN is dropped
 * below, so this list must cover everything `mapSearchResponseToHits` reads.
 */
export const OPEN_LIBRARY_SEARCH_FIELDS = [
  "key",
  "title",
  "author_name",
  "isbn",
  "first_publish_year",
  "publisher",
] as const satisfies readonly (keyof OpenLibrarySearchDoc)[];

export type OpenLibrarySearchResponse = {
  docs?: OpenLibrarySearchDoc[];
};

export function mapSearchResponseToHits(
  payload: OpenLibrarySearchResponse,
  maxResults: number,
): BookCatalogHit[] {
  const docs = payload.docs ?? [];
  const hits: BookCatalogHit[] = [];
  for (const doc of docs) {
    if (hits.length >= maxResults) break;
    const title = doc.title?.trim();
    if (!title) continue;
    const isbn = Array.isArray(doc.isbn) ? pickPreferredIsbn(doc.isbn) : undefined;
    if (!isbn) continue;
    const hit: BookCatalogHit = { isbn, title };
    const authors = doc.author_name?.map((name) => name.trim()).filter((name) => name !== "");
    if (authors && authors.length > 0) hit.author = authors.join(", ");
    if (
      typeof doc.first_publish_year === "number" &&
      doc.first_publish_year >= 1000 &&
      doc.first_publish_year <= 2100
    ) {
      hit.publicationYear = doc.first_publish_year;
    }
    const publisher = doc.publisher?.[0]?.trim();
    if (publisher) hit.publisher = publisher;
    const workId = typeof doc.key === "string" ? normalizeOpenLibraryWorkKey(doc.key) : "";
    if (workId !== "") hit.workId = workId;
    hits.push(hit);
  }
  return hits;
}
