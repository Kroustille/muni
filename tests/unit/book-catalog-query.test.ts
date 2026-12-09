import { describe, expect, it } from "vitest";

import {
  bookCatalogSearchCacheKey,
  parseBookCatalogSearchQuery,
  prepareBookCatalogTitleSearchQuery,
} from "@/domain/book-catalog-query";

describe("prepareBookCatalogTitleSearchQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(prepareBookCatalogTitleSearchQuery("  Le   Petit \t Prince  ")).toBe("Le Petit Prince");
  });

  it("keeps leading articles: stripping them made Open Library rank the right work lower", () => {
    expect(prepareBookCatalogTitleSearchQuery("Les Possibles")).toBe("Les Possibles");
    expect(prepareBookCatalogTitleSearchQuery("L'Étranger")).toBe("L'Étranger");
    expect(prepareBookCatalogTitleSearchQuery("de la terre à la lune")).toBe(
      "de la terre à la lune",
    );
  });

  it("types the typographic apostrophe as a plain one", () => {
    expect(prepareBookCatalogTitleSearchQuery("L’Arabe du futur")).toBe("L'Arabe du futur");
  });
});

describe("parseBookCatalogSearchQuery", () => {
  it("detects ISBN queries and normalizes to ISBN-13", () => {
    expect(parseBookCatalogSearchQuery("978-2-07-036822-8")).toEqual({
      kind: "isbn",
      isbn: "9782070368228",
    });
  });

  it("detects labelled ISBNs typed with an ISBN-13 prefix and en dashes", () => {
    expect(parseBookCatalogSearchQuery("ISBN-13 : 978–2–07–061275–8")).toEqual({
      kind: "isbn",
      isbn: "9782070612758",
    });
  });

  it("treats non-ISBN input as title search text, as typed", () => {
    expect(parseBookCatalogSearchQuery("  le   Dune  ")).toEqual({
      kind: "title",
      searchText: "le Dune",
    });
  });
});

describe("bookCatalogSearchCacheKey", () => {
  it("is insensitive to accents, case, extra whitespace and the apostrophe style", () => {
    const key = bookCatalogSearchCacheKey("L'Étranger", 10);
    expect(bookCatalogSearchCacheKey("l’etranger", 10)).toBe(key);
    expect(bookCatalogSearchCacheKey("  L'ÉTRANGER ", 10)).toBe(key);
  });

  it("keeps articles, since they change the request", () => {
    expect(bookCatalogSearchCacheKey("Le Petit Prince", 20)).not.toBe(
      bookCatalogSearchCacheKey("Petit Prince", 20),
    );
  });

  it("namespaces keys under search:v3 so entries cached before French editions are ignored", () => {
    expect(bookCatalogSearchCacheKey("Le Petit Prince", 20)).toBe("search:v3:le petit prince:20");
  });
});
