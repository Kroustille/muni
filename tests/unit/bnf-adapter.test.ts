import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { createBnfBookCatalogLookup } from "@/adapters/bnf/book-catalog-lookup";
import { CatalogLookupError } from "@/application/ports/book-catalog-lookup";
import { InMemoryCatalogCacheRepository } from "../helpers/in-memory-catalog-cache-repository";

const API_BASE = "https://catalogue.bnf.test/api/SRU";
const FIXTURES = join(process.cwd(), "tests/fixtures/bnf");
const NOW = new Date("2026-12-01T00:00:00.000Z");

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), "utf8");
}

function xmlResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/xml;charset=UTF-8" } });
}

/** The ISBN inside an SRU `bib.isbn adj "<isbn>"` query. */
function queriedIsbn(input: RequestInfo | URL): string | undefined {
  const query = new URL(String(input)).searchParams.get("query") ?? "";
  return /^bib\.isbn adj "(.+)"$/.exec(query)?.[1];
}

/** Mimics BnF SRU: known ISBNs return their saved response, any other ISBN zero records. */
function sruFetch(responses: Record<string, string>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const isbn = queriedIsbn(input);
    const name = isbn === undefined ? undefined : responses[isbn];
    return xmlResponse(fixture(name ?? "sru-9782205049657-no-records.xml"));
  });
}

describe("BnF SRU BookCatalogLookup adapter", () => {
  it("queries the SRU API by ISBN-13 in UNIMARC and maps the record", async () => {
    const fetch = sruFetch({ "9782072895098": "sru-9782072895098-anomalie.xml" });
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE });

    await expect(lookup.lookupByIsbn("9782072895098")).resolves.toMatchObject({
      isbn: "9782072895098",
      title: "L'anomalie",
      author: "Hervé Le Tellier",
      publisher: "Gallimard",
    });

    expect(fetch).toHaveBeenCalledOnce();
    const [input, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(input).toBe(
      `${API_BASE}?version=1.2&operation=searchRetrieve` +
        "&query=bib.isbn%20adj%20%229782072895098%22&recordSchema=unimarcXchange&maximumRecords=3",
    );
    expect(init.headers).toMatchObject({ "User-Agent": expect.stringMatching(/^Muni\//) });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("retries with the ISBN-10 for older records that only carry it", async () => {
    const fetch = sruFetch({ "2205049658": "sru-2205049658-blacksad.xml" });
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE });

    await expect(lookup.lookupByIsbn("9782205049657")).resolves.toMatchObject({
      isbn: "9782205049657",
      title: "Quelque part entre les ombres",
    });
    expect(fetch.mock.calls.map(([input]) => queriedIsbn(input))).toEqual([
      "9782205049657",
      "2205049658",
    ]);
  });

  it("returns null when neither ISBN form is known, and skips the ISBN-10 retry for 979 ISBNs", async () => {
    const fetch = sruFetch({});
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE });

    await expect(lookup.lookupByIsbn("9782070000005")).resolves.toBeNull();
    await expect(lookup.lookupByIsbn("9791041412846")).resolves.toBeNull();
    expect(fetch.mock.calls.map(([input]) => queriedIsbn(input))).toEqual([
      "9782070000005",
      "2070000001",
      "9791041412846",
    ]);
  });

  it("caches hits under its own provider key for the catalog TTL", async () => {
    const fetch = sruFetch({ "9782072895098": "sru-9782072895098-anomalie.xml" });
    const cache = new InMemoryCatalogCacheRepository();
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE, cache, now: () => NOW });

    const first = await lookup.lookupByIsbn("9782072895098");
    const second = await lookup.lookupByIsbn("9782072895098");

    expect(second).toEqual(first);
    expect(fetch).toHaveBeenCalledOnce();
    await expect(cache.get("bnf", "9782072895098", NOW)).resolves.toEqual(first);
    await expect(cache.get("open_library", "9782072895098", NOW)).resolves.toBeNull();
  });

  it("does not cache misses", async () => {
    const fetch = sruFetch({});
    const cache = new InMemoryCatalogCacheRepository();
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE, cache, now: () => NOW });

    await lookup.lookupByIsbn("9791041412846");
    await lookup.lookupByIsbn("9791041412846");

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["an HTTP error", async () => xmlResponse("Service Unavailable", 503)],
    [
      "a network failure",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
    ["an SRU diagnostic", async () => xmlResponse(fixture("sru-diagnostic-unknown-schema.xml"))],
    ["a maintenance page", async () => xmlResponse("<html><body>Maintenance</body></html>")],
  ])("throws CatalogLookupError on %s", async (_label, respond) => {
    const lookup = createBnfBookCatalogLookup({ fetch: vi.fn(respond), apiBase: API_BASE });
    await expect(lookup.lookupByIsbn("9782072895098")).rejects.toBeInstanceOf(CatalogLookupError);
  });

  it("turns a request that outlives the timeout into a CatalogLookupError", async () => {
    const hang = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const lookup = createBnfBookCatalogLookup({ fetch: hang, apiBase: API_BASE, timeoutMs: 10 });

    await expect(lookup.lookupByIsbn("9782072895098")).rejects.toBeInstanceOf(CatalogLookupError);
  });

  it("does not search by title (ISBN-only provider)", async () => {
    const fetch = sruFetch({});
    const lookup = createBnfBookCatalogLookup({ fetch, apiBase: API_BASE });

    await expect(lookup.searchByTitle("L'anomalie")).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});
