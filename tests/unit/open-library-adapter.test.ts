import { describe, expect, it, vi } from "vitest";

import { CatalogLookupError } from "@/application/ports/book-catalog-lookup";
import { createOpenLibraryBookCatalogLookup } from "@/adapters/open-library/book-catalog-lookup";
import type { OpenLibrarySearchDoc } from "@/adapters/open-library/open-library-search-mapper";
import { InMemoryCatalogCacheRepository } from "../helpers/in-memory-catalog-cache-repository";

const API_BASE = "https://openlibrary.test";
const ISBN = "9782070368228";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Fields search.json returns when the request has no `fields=` parameter (observed
 * live, December 2026). `isbn` and `publisher` are not part of it.
 */
const DEFAULT_SEARCH_FIELDS = [
  "key",
  "title",
  "author_name",
  "author_key",
  "first_publish_year",
  "language",
  "cover_i",
  "edition_count",
  "has_fulltext",
];

/** Edition fields returned for `fields=editions` without `editions.*` sub-fields (observed live). */
const DEFAULT_EDITION_FIELDS = ["key", "title", "publisher", "isbn"];

type FullEditionDoc = Record<string, unknown>;
type FullSearchDoc = Omit<OpenLibrarySearchDoc, "editions"> &
  Record<string, unknown> & { editions?: { docs: FullEditionDoc[] } };

function project(doc: Record<string, unknown>, fields: string[]): Record<string, unknown> {
  if (fields.includes("*")) return { ...doc };
  return Object.fromEntries(Object.entries(doc).filter(([key]) => fields.includes(key)));
}

/**
 * The `editions` sub-document: only present when `fields` names `editions` (sub-fields alone
 * return nothing), restricted to the requested `editions.*` sub-fields when there are some.
 */
function projectEditions(doc: FullSearchDoc, fields: string[]) {
  if (!doc.editions || !fields.includes("editions")) return {};
  const requested = fields
    .filter((field) => field.startsWith("editions."))
    .map((field) => field.slice("editions.".length));
  const editionFields = requested.length > 0 ? requested : DEFAULT_EDITION_FIELDS;
  const docs = doc.editions.docs;
  return {
    editions: {
      numFound: docs.length,
      start: 0,
      numFoundExact: true,
      docs: docs.slice(0, 1).map((edition) => project(edition, editionFields)),
    },
  };
}

/**
 * Mimics Open Library search.json: honours `limit` and only returns the requested `fields`.
 * With `lang=fr` the real API puts the best French edition first in `editions.docs`; test
 * docs list that edition first.
 */
function openLibrarySearchResponse(url: string, docs: FullSearchDoc[]): Response {
  const params = new URL(url).searchParams;
  const requested = params.get("fields");
  const fields = requested === null ? DEFAULT_SEARCH_FIELDS : requested.split(",");
  const limit = Number(params.get("limit") ?? "100");
  return jsonResponse({
    numFound: docs.length,
    start: 0,
    numFoundExact: true,
    docs: docs.slice(0, limit).map((doc) => {
      const { editions: _editions, ...work } = doc;
      return {
        ...project(
          work,
          fields.filter((field) => field !== "editions"),
        ),
        ...projectEditions(doc, fields),
      };
    }),
  });
}

function petitPrinceDoc(overrides: Partial<FullSearchDoc> = {}): FullSearchDoc {
  return {
    key: "/works/OL10263W",
    title: "Le Petit Prince",
    author_name: ["Antoine de Saint-Exupéry"],
    author_key: ["OL34184A"],
    isbn: ["0547338023", "9782070368228"],
    first_publish_year: 1943,
    publisher: ["Gallimard"],
    language: ["fre", "eng"],
    cover_i: 10708272,
    edition_count: 700,
    has_fulltext: true,
    ...overrides,
  };
}

function urlOf(input: RequestInfo | URL): string {
  return String(input);
}

describe("Open Library BookCatalogLookup adapter", () => {
  it("returns null when the edition is not found", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 404 }));
    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    expect(await lookup.lookupByIsbn(ISBN)).toBeNull();
    expect(fetch).toHaveBeenCalledWith(`${API_BASE}/isbn/${ISBN}.json`, expect.any(Object));
  });

  it("maps edition, author, and work payloads to BookCatalogHit", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url === `${API_BASE}/isbn/${ISBN}.json`) {
        return jsonResponse({
          title: "Le Petit Prince",
          publishers: [" Gallimard "],
          number_of_pages: 96,
          publish_date: "1943",
          authors: [{ key: "/authors/OL123A" }],
          works: [{ key: "/works/OL456W" }],
        });
      }
      if (url === `${API_BASE}/authors/OL123A.json`) {
        return jsonResponse({ name: "Antoine de Saint-Exupéry" });
      }
      if (url === `${API_BASE}/works/OL456W.json`) {
        return jsonResponse({
          description: { type: "/type/text", value: "  A pilot meets a prince.  " },
          subjects: ["/subjects/Children's_fiction", "French literature"],
        });
      }
      return new Response("missing", { status: 404 });
    });

    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    await expect(lookup.lookupByIsbn(ISBN)).resolves.toEqual({
      isbn: ISBN,
      title: "Le Petit Prince",
      author: "Antoine de Saint-Exupéry",
      synopsis: "A pilot meets a prince.",
      genres: ["Children's_fiction", "French literature"],
      publicationYear: 1943,
      publisher: "Gallimard",
      pageCount: 96,
      workId: "OL456W",
    });
  });

  it("gives an ISBN hit the cover key of its edition's first cover (016 covers)", async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      urlOf(input) === `${API_BASE}/isbn/${ISBN}.json`
        ? jsonResponse({ title: "Le Petit Prince", covers: [-1, 2137711, 42] })
        : new Response("missing", { status: 404 }),
    );
    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    await expect(lookup.lookupByIsbn(ISBN)).resolves.toMatchObject({
      coverKey: "olcover:2137711",
    });
  });

  it("returns null when the edition has no title", async () => {
    const fetch = vi.fn(async () => jsonResponse({ publishers: ["X"] }));
    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    expect(await lookup.lookupByIsbn(ISBN)).toBeNull();
  });

  it("throws CatalogLookupError on provider HTTP errors", async () => {
    const fetch = vi.fn(async () => new Response("error", { status: 500 }));
    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    await expect(lookup.lookupByIsbn(ISBN)).rejects.toBeInstanceOf(CatalogLookupError);
  });

  describe("request hygiene", () => {
    it("sends a User-Agent and a timeout signal with every Open Library request", async () => {
      const fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url.includes("/search.json?"))
          return openLibrarySearchResponse(url, [petitPrinceDoc()]);
        if (url.endsWith(`/isbn/${ISBN}.json`)) {
          return jsonResponse({
            title: "Le Petit Prince",
            authors: [{ key: "/authors/OL123A" }],
            works: [{ key: "/works/OL456W" }],
          });
        }
        if (url.endsWith("/authors/OL123A.json")) return jsonResponse({ name: "Saint-Exupéry" });
        return jsonResponse({});
      });
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });

      await lookup.lookupByIsbn(ISBN);
      await lookup.searchByTitle("petit prince");

      expect(fetch).toHaveBeenCalledTimes(4);
      for (const [, init] of fetch.mock.calls as unknown as [string, RequestInit][]) {
        expect(init.headers).toMatchObject({ "User-Agent": expect.stringMatching(/^Muni\//) });
        expect(init.signal).toBeInstanceOf(AbortSignal);
      }
    });

    it("turns a request that outlives the timeout into a CatalogLookupError", async () => {
      const hang = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      );
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch: hang,
        apiBase: API_BASE,
        timeoutMs: 10,
      });

      await expect(lookup.lookupByIsbn(ISBN)).rejects.toBeInstanceOf(CatalogLookupError);
      await expect(lookup.searchByTitle("petit prince")).rejects.toBeInstanceOf(CatalogLookupError);
    });
  });

  describe("best-effort author and work enrichment", () => {
    function editionFetch(options: {
      author: () => Promise<Response>;
      work: () => Promise<Response>;
    }) {
      return vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url === `${API_BASE}/isbn/${ISBN}.json`) {
          return jsonResponse({
            title: "Le Petit Prince",
            publishers: ["Gallimard"],
            authors: [{ key: "/authors/OL123A" }],
            works: [{ key: "/works/OL456W" }],
          });
        }
        if (url === `${API_BASE}/authors/OL123A.json`) return options.author();
        if (url === `${API_BASE}/works/OL456W.json`) return options.work();
        return new Response("missing", { status: 404 });
      });
    }

    const okAuthor = async () => jsonResponse({ name: "Antoine de Saint-Exupéry" });
    const okWork = async () => jsonResponse({ description: "A pilot meets a prince." });

    it("still returns the edition when an author request fails", async () => {
      for (const author of [
        async () => new Response("error", { status: 500 }),
        async () => {
          throw new TypeError("fetch failed");
        },
      ]) {
        const lookup = createOpenLibraryBookCatalogLookup({
          fetch: editionFetch({ author, work: okWork }),
          apiBase: API_BASE,
        });
        await expect(lookup.lookupByIsbn(ISBN)).resolves.toEqual({
          isbn: ISBN,
          title: "Le Petit Prince",
          publisher: "Gallimard",
          synopsis: "A pilot meets a prince.",
          workId: "OL456W",
        });
      }
    });

    it("still returns the edition when the work request fails", async () => {
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch: editionFetch({
          author: okAuthor,
          work: async () => new Response("unavailable", { status: 503 }),
        }),
        apiBase: API_BASE,
      });
      await expect(lookup.lookupByIsbn(ISBN)).resolves.toEqual({
        isbn: ISBN,
        title: "Le Petit Prince",
        author: "Antoine de Saint-Exupéry",
        publisher: "Gallimard",
        workId: "OL456W",
      });
    });

    it("does not cache a hit whose enrichment failed, so the next lookup can complete it", async () => {
      const fetch = editionFetch({
        author: async () => new Response("error", { status: 500 }),
        work: okWork,
      });
      const cache = new InMemoryCatalogCacheRepository();
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch,
        apiBase: API_BASE,
        cache,
        now: () => new Date("2026-06-01T00:00:00.000Z"),
      });

      await lookup.lookupByIsbn(ISBN);
      await lookup.lookupByIsbn(ISBN);

      const editionCalls = fetch.mock.calls.filter(([input]) => urlOf(input).includes("/isbn/"));
      expect(editionCalls).toHaveLength(2);
    });
  });

  describe("searchByTitle", () => {
    it("maps Open Library search.json and caches results", async () => {
      const fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url.includes("/search.json?"))
          return openLibrarySearchResponse(url, [petitPrinceDoc()]);
        return new Response("unexpected", { status: 404 });
      });
      const cache = new InMemoryCatalogCacheRepository();
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch,
        apiBase: API_BASE,
        cache,
        now: () => new Date("2026-06-01T00:00:00.000Z"),
      });

      await expect(lookup.searchByTitle("petit prince")).resolves.toEqual([
        {
          isbn: "9782070368228",
          title: "Le Petit Prince",
          author: "Antoine de Saint-Exupéry",
          publicationYear: 1943,
          publisher: "Gallimard",
          workId: "OL10263W",
          coverKey: "olcover:10708272",
        },
      ]);

      await expect(lookup.searchByTitle("petit prince")).resolves.toHaveLength(1);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("requests isbn and every mapped field explicitly, since search.json omits isbn by default", async () => {
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), [petitPrinceDoc()]),
      );
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });

      await expect(lookup.searchByTitle("petit prince")).resolves.toHaveLength(1);

      const fields = new URL(urlOf(fetch.mock.calls[0]![0])).searchParams.get("fields");
      expect(fields?.split(",")).toEqual(
        expect.arrayContaining([
          "key",
          "title",
          "author_name",
          "isbn",
          "first_publish_year",
          "publisher",
          "cover_i",
          "editions",
          "editions.title",
          "editions.isbn",
          "editions.publisher",
          "editions.cover_i",
        ]),
      );
    });

    it("asks for French editions and shows the best one's title and ISBN", async () => {
      const crawdads: FullSearchDoc = {
        key: "/works/OL18766691W",
        title: "Where the Crawdads Sing",
        author_name: ["Delia Owens"],
        isbn: ["9780735219090", "9783453424012"],
        first_publish_year: 2018,
        publisher: ["G.P. Putnam's Sons"],
        language: ["eng", "fre", "ger"],
        editions: {
          docs: [
            {
              key: "/books/OL47449438M",
              title: "Là où chantent les ecrevisses",
              language: ["fre"],
              publisher: ["de Noyelles"],
              isbn: ["9782298166569", "2298166560"],
            },
          ],
        },
      };
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), [crawdads]),
      );
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });

      await expect(lookup.searchByTitle("Là où chantent les écrevisses")).resolves.toEqual([
        {
          isbn: "9782298166569",
          title: "Là où chantent les ecrevisses",
          author: "Delia Owens",
          publicationYear: 2018,
          publisher: "de Noyelles",
          workId: "OL18766691W",
        },
      ]);
      expect(new URL(urlOf(fetch.mock.calls[0]![0])).searchParams.get("lang")).toBe("fr");
    });

    it("requests 20 docs and applies the caller limit after dropping docs without ISBN", async () => {
      const withoutIsbn = Array.from({ length: 12 }, (_, index) =>
        petitPrinceDoc({ key: `/works/OL${index}W`, title: `Sans ISBN ${index}`, isbn: undefined }),
      );
      const withIsbn = Array.from({ length: 10 }, (_, index) =>
        petitPrinceDoc({ key: `/works/OL${100 + index}W`, title: `Avec ISBN ${index}` }),
      );
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), [...withoutIsbn, ...withIsbn]),
      );
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });

      const hits = await lookup.searchByTitle("petit prince", 5);

      expect(new URL(urlOf(fetch.mock.calls[0]![0])).searchParams.get("limit")).toBe("20");
      expect(hits.map((hit) => hit.title)).toEqual([
        "Avec ISBN 0",
        "Avec ISBN 1",
        "Avec ISBN 2",
        "Avec ISBN 3",
        "Avec ISBN 4",
      ]);
    });

    it("never returns more than 20 hits", async () => {
      const docs = Array.from({ length: 40 }, (_, index) =>
        petitPrinceDoc({ key: `/works/OL${index}W`, title: `Titre ${index}` }),
      );
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), docs),
      );
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
      await expect(lookup.searchByTitle("petit prince", 100)).resolves.toHaveLength(20);
    });

    it("does not cache empty title results", async () => {
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), []),
      );
      const cache = new InMemoryCatalogCacheRepository();
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch,
        apiBase: API_BASE,
        cache,
        now: () => new Date("2026-06-01T00:00:00.000Z"),
      });

      await expect(lookup.searchByTitle("livre introuvable")).resolves.toEqual([]);
      await expect(lookup.searchByTitle("livre introuvable")).resolves.toEqual([]);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it("ignores results cached under the v2 key, from before French editions", async () => {
      const now = new Date("2026-06-01T00:00:00.000Z");
      const cache = new InMemoryCatalogCacheRepository();
      await cache.upsert({
        provider: "open_library",
        cacheKey: "search:v2:petit prince:20",
        payload: [{ isbn: "9780547338026", title: "The Little Prince" }],
        fetchedAt: now,
      });
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), [petitPrinceDoc()]),
      );
      const lookup = createOpenLibraryBookCatalogLookup({
        fetch,
        apiBase: API_BASE,
        cache,
        now: () => now,
      });

      await expect(lookup.searchByTitle("petit prince")).resolves.toHaveLength(1);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("sends the title query as given, leading article included", async () => {
      const fetch = vi.fn(async (input: RequestInfo | URL) =>
        openLibrarySearchResponse(urlOf(input), []),
      );
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });

      await lookup.searchByTitle("  Le Petit Prince ");

      expect(new URL(urlOf(fetch.mock.calls[0]![0])).searchParams.get("q")).toBe("Le Petit Prince");
    });

    it("returns nothing for a blank query without calling Open Library", async () => {
      const fetch = vi.fn();
      const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
      await expect(lookup.searchByTitle("   ")).resolves.toEqual([]);
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  it("retries ISBN lookup with ISBN-10 when ISBN-13 is missing", async () => {
    const isbn13 = "9782070368228";
    const isbn10 = "207036822X";
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url === `${API_BASE}/isbn/${isbn13}.json`) {
        return new Response("", { status: 404 });
      }
      if (url === `${API_BASE}/isbn/${isbn10}.json`) {
        return jsonResponse({ title: "Le Petit Prince" });
      }
      return new Response("missing", { status: 404 });
    });
    const lookup = createOpenLibraryBookCatalogLookup({ fetch, apiBase: API_BASE });
    await expect(lookup.lookupByIsbn(isbn13)).resolves.toMatchObject({
      isbn: isbn13,
      title: "Le Petit Prince",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("serves fresh cache hits without calling Open Library", async () => {
    const fetch = vi.fn(async () => jsonResponse({ title: "Unexpected fetch" }));
    const cache = new InMemoryCatalogCacheRepository();
    const now = new Date("2026-06-01T00:00:00.000Z");
    await cache.upsert({
      provider: "open_library",
      cacheKey: ISBN,
      payload: { isbn: ISBN, title: "Cached title" },
      fetchedAt: now,
    });

    const lookup = createOpenLibraryBookCatalogLookup({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => now,
    });

    await expect(lookup.lookupByIsbn(ISBN)).resolves.toEqual({
      isbn: ISBN,
      title: "Cached title",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
