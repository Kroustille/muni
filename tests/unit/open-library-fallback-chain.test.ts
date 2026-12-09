import { describe, expect, it, vi } from "vitest";

import { createChainedBookCatalogLookup } from "@/application/books/chained-book-catalog-lookup";
import {
  CatalogLookupError,
  type BookCatalogHit,
  type BookCatalogLookup,
} from "@/application/ports/book-catalog-lookup";
import { createOpenLibraryBookCatalogLookup } from "@/adapters/open-library/book-catalog-lookup";

const SAMPLE_HIT: BookCatalogHit = {
  isbn: "9782070368228",
  title: "Le Petit Prince",
  author: "Antoine de Saint-Exupéry",
};
const ISBN = "9782253937715";
const BNF_HIT: BookCatalogHit = { isbn: ISBN, title: "La plus secrète mémoire des hommes" };

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("chained book catalog lookup (OL primary, stub fallback)", () => {
  it("returns the primary hit without calling fallback", async () => {
    const primary: BookCatalogLookup = {
      lookupByIsbn: vi.fn(async () => SAMPLE_HIT),
      searchByTitle: vi.fn(async () => [SAMPLE_HIT]),
    };
    const fallback: BookCatalogLookup = {
      lookupByIsbn: vi.fn(async () => ({ isbn: "999", title: "Fallback" })),
      searchByTitle: vi.fn(async () => [{ isbn: "999", title: "Fallback" }]),
    };

    const catalog = createChainedBookCatalogLookup({ primary, fallback });
    await expect(catalog.lookupByIsbn("9782070368228")).resolves.toEqual(SAMPLE_HIT);
    await expect(catalog.searchByTitle("petit prince")).resolves.toEqual([SAMPLE_HIT]);
    expect(fallback.lookupByIsbn).not.toHaveBeenCalled();
    expect(fallback.searchByTitle).not.toHaveBeenCalled();
  });

  it("delegates to fallback when Open Library returns empty", async () => {
    const primaryFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/isbn/")) return new Response("", { status: 404 });
      if (url.includes("/search.json")) {
        return jsonResponse({ docs: [] });
      }
      return new Response("missing", { status: 404 });
    });
    const primary = createOpenLibraryBookCatalogLookup({
      fetch: primaryFetch,
      apiBase: "https://openlibrary.test",
    });

    const fallbackHit: BookCatalogHit = { isbn: "9780000000001", title: "Stubbed title" };
    const fallback: BookCatalogLookup = {
      lookupByIsbn: vi.fn(async () => fallbackHit),
      searchByTitle: vi.fn(async () => [fallbackHit]),
    };

    const catalog = createChainedBookCatalogLookup({ primary, fallback });
    await expect(catalog.lookupByIsbn("9782070368228")).resolves.toEqual(fallbackHit);
    await expect(catalog.searchByTitle("introuvable")).resolves.toEqual([fallbackHit]);
    expect(fallback.lookupByIsbn).toHaveBeenCalledOnce();
    expect(fallback.searchByTitle).toHaveBeenCalledOnce();
  });

  it("returns null or empty when no fallback adapter is configured", async () => {
    const primary: BookCatalogLookup = {
      lookupByIsbn: vi.fn(async () => null),
      searchByTitle: vi.fn(async () => []),
    };
    const catalog = createChainedBookCatalogLookup({ primary });
    await expect(catalog.lookupByIsbn("9782070368228")).resolves.toBeNull();
    await expect(catalog.searchByTitle("vide")).resolves.toEqual([]);
  });

  it("propagates a primary error when no fallback adapter is configured", async () => {
    const primaryError = new CatalogLookupError("Open Library down");
    const catalog = createChainedBookCatalogLookup({
      primary: {
        lookupByIsbn: vi.fn(async () => Promise.reject(primaryError)),
        searchByTitle: vi.fn(),
      },
    });
    await expect(catalog.lookupByIsbn(ISBN)).rejects.toBe(primaryError);
  });
});

type Outcome = "hit" | "miss" | "error";

function stubLookup(outcome: Outcome, hit: BookCatalogHit, error: Error) {
  return {
    lookupByIsbn: vi.fn(async () => {
      if (outcome === "error") throw error;
      return outcome === "hit" ? hit : null;
    }),
    searchByTitle: vi.fn(async () => [] as BookCatalogHit[]),
  } satisfies BookCatalogLookup;
}

/**
 * ISBN lookups report "not found" only when every provider answered "not found"; a provider
 * that failed without any provider finding the book surfaces as a CatalogLookupError (502),
 * so the user retries instead of being told the book does not exist.
 */
describe("chained ISBN lookup: Open Library first, BnF as fallback", () => {
  const openLibraryError = new CatalogLookupError("Open Library request failed (503)");
  const bnfError = new CatalogLookupError("BnF SRU request failed (503)");

  function chain(openLibrary: Outcome, bnf: Outcome) {
    const primary = stubLookup(openLibrary, SAMPLE_HIT, openLibraryError);
    const fallback = stubLookup(bnf, BNF_HIT, bnfError);
    return { primary, fallback, catalog: createChainedBookCatalogLookup({ primary, fallback }) };
  }

  it("asks BnF when Open Library does not know the ISBN", async () => {
    const { catalog, fallback } = chain("miss", "hit");
    await expect(catalog.lookupByIsbn(ISBN)).resolves.toEqual(BNF_HIT);
    expect(fallback.lookupByIsbn).toHaveBeenCalledWith(ISBN);
  });

  it("returns null only when both providers answered not found", async () => {
    await expect(chain("miss", "miss").catalog.lookupByIsbn(ISBN)).resolves.toBeNull();
  });

  it("still asks BnF when Open Library fails, and returns its hit", async () => {
    await expect(chain("error", "hit").catalog.lookupByIsbn(ISBN)).resolves.toEqual(BNF_HIT);
  });

  it("surfaces the Open Library error when it failed and BnF does not know the ISBN", async () => {
    await expect(chain("error", "miss").catalog.lookupByIsbn(ISBN)).rejects.toBe(openLibraryError);
  });

  it("surfaces the BnF error when Open Library does not know the ISBN and BnF fails", async () => {
    await expect(chain("miss", "error").catalog.lookupByIsbn(ISBN)).rejects.toBe(bnfError);
  });

  it("surfaces the Open Library error when both providers fail", async () => {
    await expect(chain("error", "error").catalog.lookupByIsbn(ISBN)).rejects.toBe(openLibraryError);
  });

  it("lets programming errors through without asking BnF", async () => {
    const bug = new TypeError("Cannot read properties of undefined");
    const fallback = stubLookup("hit", BNF_HIT, bnfError);
    const catalog = createChainedBookCatalogLookup({
      primary: { lookupByIsbn: vi.fn(async () => Promise.reject(bug)), searchByTitle: vi.fn() },
      fallback,
    });

    await expect(catalog.lookupByIsbn(ISBN)).rejects.toBe(bug);
    expect(fallback.lookupByIsbn).not.toHaveBeenCalled();
  });

  it("propagates title search errors without asking the fallback", async () => {
    const { primary, fallback, catalog } = chain("hit", "hit");
    primary.searchByTitle.mockRejectedValue(openLibraryError);

    await expect(catalog.searchByTitle("petit prince")).rejects.toBe(openLibraryError);
    expect(fallback.searchByTitle).not.toHaveBeenCalled();
  });
});
