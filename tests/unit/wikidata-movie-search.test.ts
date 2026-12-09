import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { MovieCatalogSearchError } from "@/application/ports/movie-catalog-search";
import {
  buildWikidataEntitySearchParams,
  buildWikidataFullTextSearchParams,
  buildWikidataGetEntitiesParams,
  createWikidataMovieCatalogSearch,
} from "@/adapters/wikidata/movie-catalog-search";
import { InMemoryCatalogCacheRepository } from "../helpers/in-memory-catalog-cache-repository";

const API_BASE = "https://wikidata.test/w/api.php";
const NOW = new Date("2026-12-09T00:00:00.000Z");

type Entities = Record<string, unknown>;

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function loadFixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(join(__dirname, "../fixtures/wikidata", name), "utf8")) as T;
}

/** Live API shapes captured Dec 2026 (see tests/fixtures/wikidata/live-*.json). */
const liveEntities = loadFixture<{ entities: Entities }>("live-entities.json").entities;
const livePeople = loadFixture<{ entities: Entities }>("live-people-labels.json").entities;
const liveSearchLaLaLand = loadFixture("live-search-la-la-land.json");
const liveFullTextDune = loadFixture("live-fulltext-dune-deuxieme-partie.json");
const episodeEntities = loadFixture<{ entities: Entities }>("episode-entity.json").entities;

/** wbsearchentities body when nothing matches (live shape). */
function emptyEntitySearch(query: string) {
  return { searchinfo: { search: query }, search: [], success: 1 };
}

/** list=search body when nothing matches (live shape). */
const EMPTY_FULL_TEXT = { batchcomplete: "", query: { searchinfo: { totalhits: 0 }, search: [] } };

type FakeWikidata = {
  entitySearch?: (url: URL) => unknown;
  fullTextSearch?: (url: URL) => unknown;
  entities?: Entities;
  fail?: (url: URL) => Response | null;
};

function actionOf(url: URL): string {
  const action = url.searchParams.get("action");
  if (action === "query" && url.searchParams.get("list") === "search") return "fulltext";
  return action ?? "";
}

/** Serves wbsearchentities, list=search and wbgetentities like the live API. */
function fakeWikidata(fake: FakeWikidata) {
  const entities = { ...liveEntities, ...livePeople, ...episodeEntities, ...fake.entities };
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    const failure = fake.fail?.(url);
    if (failure) return failure;
    switch (actionOf(url)) {
      case "wbsearchentities":
        return jsonResponse(
          fake.entitySearch?.(url) ?? emptyEntitySearch(url.searchParams.get("search") ?? ""),
        );
      case "fulltext":
        return jsonResponse(fake.fullTextSearch?.(url) ?? EMPTY_FULL_TEXT);
      case "wbgetentities": {
        const ids = url.searchParams.get("ids")?.split("|") ?? [];
        const body: Entities = {};
        for (const id of ids) body[id] = entities[id] ?? { id, missing: "" };
        return jsonResponse({ entities: body, success: 1 });
      }
      default:
        return new Response("unexpected", { status: 404 });
    }
  });
}

function requestedActions(fetch: ReturnType<typeof fakeWikidata>): string[] {
  return fetch.mock.calls.map(([input]) => actionOf(new URL(String(input))));
}

describe("Wikidata movie catalog search adapter", () => {
  it("returns empty results for blank queries without calling fetch", async () => {
    const fetch = vi.fn();
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.searchByTitle("   ")).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses French-first wbsearchentities params", () => {
    expect(buildWikidataEntitySearchParams("Amélie", 10)).toMatchObject({
      action: "wbsearchentities",
      language: "fr",
      uselang: "fr",
      type: "item",
      limit: "10",
    });
  });

  it("asks wbgetentities for French, multilingual and English labels", () => {
    const params = buildWikidataGetEntitiesParams(["Q484048"]);
    expect(params).toMatchObject({
      action: "wbgetentities",
      ids: "Q484048",
      languages: "fr|mul|en",
      uselang: "fr",
    });
    // wbgetentities has no `language` parameter (the API answers with a warning).
    expect(params).not.toHaveProperty("language");
  });

  it("builds a full-text search restricted to film and series classes", () => {
    const params = buildWikidataFullTextSearchParams('Dune : "Deuxième" partie*', 20);
    expect(params).toMatchObject({ action: "query", list: "search", srlimit: "20" });
    expect(params.srsearch).toMatch(/^Dune Deuxième partie haswbstatement:P31=Q11424\|/);
    expect(params.srsearch).toContain("P31=Q5398426");
    expect(params.srsearch).toContain("P31=Q20650540");
  });

  it("finds a film whose only label is multilingual (mul)", async () => {
    const fetch = fakeWikidata({ entitySearch: () => liveSearchLaLaLand });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });

    const hits = await search.searchByTitle("La La Land");

    // Search order is kept; Los Angeles, a song and an episode are dropped.
    expect(hits.map((hit) => [hit.wikidataId, hit.title, hit.mediaKind, hit.releaseYear])).toEqual([
      ["Q20856802", "La La Land", "film", 2016],
      ["Q6463315", "La La Land", "series", 2010],
    ]);
  });

  it("finds a title with punctuation through the full-text search", async () => {
    // wbsearchentities matches label prefixes: "Dune deuxième partie" misses "Dune : Deuxième partie".
    const fetch = fakeWikidata({ fullTextSearch: () => liveFullTextDune });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });

    const hits = await search.searchByTitle("Dune deuxième partie");

    expect(hits).toEqual([
      expect.objectContaining({
        wikidataId: "Q109228991",
        title: "Dune : Deuxième partie",
        mediaKind: "film",
        releaseYear: 2024,
        imdbId: "tt15239678",
      }),
    ]);
    expect(requestedActions(fetch).sort()).toEqual([
      "fulltext",
      "wbgetentities",
      "wbsearchentities",
    ]);
  });

  it("lists label matches before full-text matches, without duplicates", async () => {
    const fetch = fakeWikidata({
      entitySearch: () => ({ search: [{ id: "Q155653" }, { id: "Q378913" }] }),
      fullTextSearch: () => ({ query: { search: [{ title: "Q378913" }, { title: "Q484048" }] } }),
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });

    const hits = await search.searchByTitle("anything");

    expect(hits.map((hit) => hit.wikidataId)).toEqual(["Q155653", "Q378913", "Q484048"]);
  });

  it("applies the limit after dropping non-film entities", async () => {
    const fetch = fakeWikidata({
      entitySearch: () => ({ search: [{ id: "Q1234567" }, { id: "Q65" }, { id: "Q484048" }] }),
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });

    const hits = await search.searchByTitle("Amélie", 1);

    expect(hits.map((hit) => hit.wikidataId)).toEqual(["Q484048"]);
  });

  it("caches non-empty results under a versioned key", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({ entitySearch: () => liveSearchLaLaLand });
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });
    await search.searchByTitle("La La Land");

    const cached = await cache.get("wikidata", "search:v2:la la land:20", NOW);
    expect(Array.isArray(cached) && cached.length).toBe(2);

    const offline = vi.fn();
    const cachedSearch = createWikidataMovieCatalogSearch({
      fetch: offline,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });
    await expect(cachedSearch.searchByTitle("  La La LAND ")).resolves.toHaveLength(2);
    expect(offline).not.toHaveBeenCalled();
  });

  it("does not cache empty results", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({});
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    await expect(search.searchByTitle("introuvable xyz", 5)).resolves.toEqual([]);
    await expect(search.searchByTitle("introuvable xyz", 5)).resolves.toEqual([]);

    expect(requestedActions(fetch).filter((action) => action === "wbsearchentities")).toHaveLength(
      2,
    );
    await expect(cache.get("wikidata", "search:v2:introuvable xyz:5", NOW)).resolves.toBeNull();
  });

  it("ignores search results cached before the v2 key (possibly poisoned empty lists)", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    await cache.upsert({
      provider: "wikidata",
      cacheKey: "search:la la land:20",
      payload: [],
      fetchedAt: NOW,
    });
    const fetch = fakeWikidata({ entitySearch: () => liveSearchLaLaLand });
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    await expect(search.searchByTitle("La La Land")).resolves.toHaveLength(2);
  });

  it("keeps label matches but skips the cache when the full-text search fails", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({
      entitySearch: () => liveSearchLaLaLand,
      fail: (url) => (actionOf(url) === "fulltext" ? new Response("busy", { status: 503 }) : null),
    });
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    await expect(search.searchByTitle("La La Land")).resolves.toHaveLength(2);
    await expect(cache.get("wikidata", "search:v2:la la land:20", NOW)).resolves.toBeNull();
  });

  it("throws MovieCatalogSearchError when the label search fails and full-text finds nothing", async () => {
    const fetch = fakeWikidata({
      fail: (url) =>
        actionOf(url) === "wbsearchentities" ? new Response("slow down", { status: 429 }) : null,
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.searchByTitle("Amélie")).rejects.toBeInstanceOf(MovieCatalogSearchError);
  });

  it("throws MovieCatalogSearchError when both searches fail", async () => {
    const fetch = fakeWikidata({
      fail: (url) =>
        actionOf(url) === "wbgetentities" ? null : new Response("busy", { status: 503 }),
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.searchByTitle("Amélie")).rejects.toBeInstanceOf(MovieCatalogSearchError);
  });

  it("keeps full-text matches, uncached, when the label search fails", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({
      fullTextSearch: () => liveFullTextDune,
      fail: (url) =>
        actionOf(url) === "wbsearchentities" ? new Response("busy", { status: 503 }) : null,
    });
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    const hits = await search.searchByTitle("Dune deuxième partie");

    expect(hits.map((hit) => hit.wikidataId)).toEqual(["Q109228991"]);
    await expect(
      cache.get("wikidata", "search:v2:dune deuxième partie:20", NOW),
    ).resolves.toBeNull();
  });

  it("throws on an API error sent with HTTP 200 instead of returning no results", async () => {
    // MediaWiki reports errors in the body, not with the status. Seen live on
    // wbsearchentities: {"error":{"code":"cirrussearch-too-busy-error",...}}.
    const fetch = fakeWikidata({
      entitySearch: () => ({
        error: {
          code: "cirrussearch-too-busy-error",
          info: "Search is currently too busy. Please try again later.",
        },
        servedby: "mw-api-ext",
      }),
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.searchByTitle("amelie poulain")).rejects.toThrow(
      /cirrussearch-too-busy-error/,
    );
  });

  it("throws MovieCatalogSearchError when entities cannot be fetched", async () => {
    const fetch = fakeWikidata({
      entitySearch: () => liveSearchLaLaLand,
      fail: (url) =>
        actionOf(url) === "wbgetentities" ? new Response("error", { status: 500 }) : null,
    });
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.searchByTitle("La La Land")).rejects.toBeInstanceOf(
      MovieCatalogSearchError,
    );
  });

  it("sends a User-Agent and gives up on a request after the timeout", async () => {
    const fetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE, timeoutMs: 20 });

    await expect(search.searchByTitle("Amélie")).rejects.toBeInstanceOf(MovieCatalogSearchError);
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
    expect(headers.get("User-Agent")).toMatch(/^Muni\//);
  });

  it("returns null for invalid entity ids without fetch", async () => {
    const fetch = vi.fn();
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.getDetail("not-a-qid")).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("loads director and cast labels for a detail and caches it", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({});
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    const detail = await search.getDetail("Q20856802");

    expect(detail).toMatchObject({
      wikidataId: "Q20856802",
      title: "La La Land",
      releaseYear: 2016,
      catalogRating: 8,
      director: "Damien Chazelle",
      cast: ["Emma Stone", "J. K. Simmons", "Finn Wittrock"],
    });
    const labelsCall = fetch.mock.calls
      .map(([input]) => new URL(String(input)))
      .find((url) => url.searchParams.get("props") === "labels");
    expect(labelsCall?.searchParams.get("ids")).toBe("Q18350026|Q147077|Q150482|Q5450687");
    expect(labelsCall?.searchParams.get("languages")).toBe("fr|mul|en");
    await expect(cache.get("wikidata", "entity:v2:Q20856802", NOW)).resolves.toEqual(detail);
  });

  it("returns a detail without people, uncached, when their labels fail to load", async () => {
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeWikidata({
      fail: (url) =>
        url.searchParams.get("props") === "labels" ? new Response("busy", { status: 503 }) : null,
    });
    const search = createWikidataMovieCatalogSearch({
      fetch,
      apiBase: API_BASE,
      cache,
      now: () => NOW,
    });

    const detail = await search.getDetail("Q20856802");

    expect(detail).toMatchObject({ title: "La La Land" });
    expect(detail?.director).toBeUndefined();
    await expect(cache.get("wikidata", "entity:v2:Q20856802", NOW)).resolves.toBeNull();
  });

  it("returns null for an entity that is not a film or series", async () => {
    const fetch = fakeWikidata({});
    const search = createWikidataMovieCatalogSearch({ fetch, apiBase: API_BASE });
    await expect(search.getDetail("Q65")).resolves.toBeNull();
    expect(requestedActions(fetch)).toEqual(["wbgetentities"]);
  });
});
