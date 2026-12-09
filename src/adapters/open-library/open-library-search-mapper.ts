import { bookCoverKeyToken, parseOlCoverId } from "@/domain/cover-key";
import { isFrenchLanguageGroupIsbn, pickPreferredIsbn } from "@/domain/isbn";
import { normalizeOpenLibraryWorkKey } from "@/domain/open-library-work";
import { normalizeText } from "@/domain/text";
import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";

/** An edition inside a search doc's `editions` sub-document. */
export type OpenLibrarySearchEditionDoc = {
  title?: string;
  isbn?: string[];
  publisher?: string[];
  /** The edition's Open Library cover id. */
  cover_i?: number;
};

export type OpenLibrarySearchDoc = {
  /** Work key, e.g. `/works/OL45804W`. */
  key?: string;
  title?: string;
  author_name?: string[];
  isbn?: string[];
  first_publish_year?: number;
  publisher?: string[];
  /** The work's Open Library cover id (016 covers). */
  cover_i?: number;
  /**
   * The work's editions that best match the query; with `lang=fr` the first one is the best
   * French edition when the work has one. Only the first edition is returned.
   */
  editions?: {
    numFound?: number;
    start?: number;
    numFoundExact?: boolean;
    docs?: OpenLibrarySearchEditionDoc[];
  };
};

const SEARCH_DOC_FIELDS = [
  "key",
  "title",
  "author_name",
  "isbn",
  "first_publish_year",
  "publisher",
  "cover_i",
  "editions",
] as const satisfies readonly (keyof OpenLibrarySearchDoc)[];

const EDITION_FIELDS = [
  "title",
  "isbn",
  "publisher",
  "cover_i",
] as const satisfies readonly (keyof OpenLibrarySearchEditionDoc)[];

/**
 * Fields to request from search.json via `fields=`. Open Library omits `isbn` and
 * `publisher` from its default doc shape, and every doc without an ISBN is dropped
 * below, so this list must cover everything `mapSearchResponseToHits` reads. The
 * `editions` sub-document is only returned when `editions` itself is listed.
 */
export const OPEN_LIBRARY_SEARCH_FIELDS: readonly string[] = [
  ...SEARCH_DOC_FIELDS,
  ...EDITION_FIELDS.map((field) => `editions.${field}`),
];

export type OpenLibrarySearchResponse = {
  docs?: OpenLibrarySearchDoc[];
};

/**
 * The best edition's title, unless it only differs from the work title by case or accents
 * (the work title is usually the better-kept one: "Bonjour tristesse", not "bonjour tristesse").
 */
function displayTitle(workTitle: string | undefined, editionTitle: string | undefined) {
  if (!editionTitle) return workTitle;
  if (workTitle && normalizeText(workTitle) === normalizeText(editionTitle)) return workTitle;
  return editionTitle;
}

function asList(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * True when the best edition's ISBN should be shown: it is in a French-language group, or
 * the work has none there either (a French edition from a foreign publisher, e.g. a Dutch
 * school « Petit prince », loses to the work's 978-2 ISBN).
 */
function prefersEditionIsbn(editionIsbn: string | undefined, workIsbn: string | undefined) {
  if (editionIsbn === undefined) return false;
  if (workIsbn === undefined || isFrenchLanguageGroupIsbn(editionIsbn)) return true;
  return !isFrenchLanguageGroupIsbn(workIsbn);
}

export function mapSearchResponseToHits(
  payload: OpenLibrarySearchResponse,
  maxResults: number,
): BookCatalogHit[] {
  const docs = payload.docs ?? [];
  const hits: BookCatalogHit[] = [];
  for (const doc of docs) {
    if (hits.length >= maxResults) break;
    const edition = doc.editions?.docs?.[0];
    const title = displayTitle(doc.title?.trim(), edition?.title?.trim());
    if (!title) continue;
    // The edition's ISBN and publisher go together; the work-level lists are a fallback.
    const editionIsbn = pickPreferredIsbn(asList(edition?.isbn));
    const workIsbn = pickPreferredIsbn(asList(doc.isbn));
    const fromEdition = prefersEditionIsbn(editionIsbn, workIsbn);
    const isbn = fromEdition ? editionIsbn : workIsbn;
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
    const publishers = (fromEdition ? edition?.publisher : undefined) ?? doc.publisher;
    const publisher = publishers?.[0]?.trim();
    if (publisher) hit.publisher = publisher;
    const workId = typeof doc.key === "string" ? normalizeOpenLibraryWorkKey(doc.key) : "";
    if (workId !== "") hit.workId = workId;
    // The shown edition's cover when it has one, else the work's (served by /api/covers/book).
    const coverId =
      (fromEdition ? parseOlCoverId(edition?.cover_i) : undefined) ?? parseOlCoverId(doc.cover_i);
    if (coverId !== undefined) hit.coverKey = bookCoverKeyToken(coverId);
    hits.push(hit);
  }
  return hits;
}
