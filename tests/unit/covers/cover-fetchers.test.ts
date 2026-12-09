import { describe, expect, it, vi } from "vitest";

import {
  createFixtureCoverFetchers,
  FIXTURE_NO_COVER,
} from "@/adapters/cover-fixture/fixture-cover-fetchers";
import { createOpenLibraryCoverFetcher } from "@/adapters/open-library/cover-fetcher";
import {
  commonsFilePathUrl,
  createWikidataPosterFetcher,
} from "@/adapters/wikidata/poster-fetcher";
import { CoverUpstreamError } from "@/application/ports/cover-fetchers";
import { InMemoryCatalogCacheRepository } from "../../helpers/in-memory-catalog-cache-repository";

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x01]);
const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-09T12:00:00.000Z");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Route = (url: string) => Response | Promise<Response>;

function fakeFetch(route: Route) {
  return vi.fn(async (input: RequestInfo | URL) => route(String(input)));
}

describe("Open Library cover fetcher", () => {
  it("reads the edition's positive cover ids by ISBN, with the catalog User-Agent", async () => {
    const fetch = fakeFetch((url) =>
      url === "https://openlibrary.org/isbn/9782070612758.json"
        ? json({ covers: [-1, 2137711, 0, 5.5, 8] })
        : json({}, 404),
    );
    const fetcher = createOpenLibraryCoverFetcher({ fetch });
    await expect(fetcher.coverIdsForIsbn("9782070612758")).resolves.toEqual([2137711, 8]);
    expect(fetch).toHaveBeenCalledWith(
      "https://openlibrary.org/isbn/9782070612758.json",
      expect.objectContaining({
        headers: expect.objectContaining({ "User-Agent": expect.stringMatching(/^Muni\//) }),
      }),
    );
  });

  it("retries an unknown ISBN-13 as ISBN-10", async () => {
    const fetch = fakeFetch((url) =>
      url.endsWith("/isbn/2070612759.json") ? json({ covers: [42] }) : json({}, 404),
    );
    const fetcher = createOpenLibraryCoverFetcher({ fetch });
    await expect(fetcher.coverIdsForIsbn("9782070612758")).resolves.toEqual([42]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("answers [] for an unknown ISBN or work", async () => {
    const fetcher = createOpenLibraryCoverFetcher({ fetch: fakeFetch(() => json({}, 404)) });
    await expect(fetcher.coverIdsForIsbn("9780000000002")).resolves.toEqual([]);
    await expect(fetcher.coverIdsForWork("OL1W")).resolves.toEqual([]);
  });

  it("reads work cover ids", async () => {
    const fetch = fakeFetch((url) =>
      url === "https://openlibrary.org/works/OL45804W.json"
        ? json({ covers: [7, 9] })
        : json({}, 404),
    );
    const fetcher = createOpenLibraryCoverFetcher({ fetch });
    await expect(fetcher.coverIdsForWork("OL45804W")).resolves.toEqual([7, 9]);
  });

  it("caches lookups for 30 days, and empty ones for 7 days", async () => {
    let now = T0;
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeFetch((url) =>
      url.includes("OL1W") ? json({ covers: [7] }) : json({ covers: [] }),
    );
    const fetcher = createOpenLibraryCoverFetcher({ fetch, cache, now: () => now });
    await fetcher.coverIdsForWork("OL1W");
    await fetcher.coverIdsForWork("OL2W");
    now = new Date(T0.getTime() + 7 * DAY - 1);
    await fetcher.coverIdsForWork("OL1W");
    await fetcher.coverIdsForWork("OL2W");
    expect(fetch).toHaveBeenCalledTimes(2);
    now = new Date(T0.getTime() + 7 * DAY);
    await fetcher.coverIdsForWork("OL1W");
    await fetcher.coverIdsForWork("OL2W");
    expect(fetch).toHaveBeenCalledTimes(3);
    now = new Date(T0.getTime() + 30 * DAY);
    await fetcher.coverIdsForWork("OL1W");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("throws CoverUpstreamError on HTTP errors and invalid JSON", async () => {
    const failing = createOpenLibraryCoverFetcher({ fetch: fakeFetch(() => json({}, 503)) });
    await expect(failing.coverIdsForWork("OL1W")).rejects.toBeInstanceOf(CoverUpstreamError);
    const garbled = createOpenLibraryCoverFetcher({
      fetch: fakeFetch(() => new Response("<html>", { status: 200 })),
    });
    await expect(garbled.coverIdsForWork("OL1W")).rejects.toBeInstanceOf(CoverUpstreamError);
  });

  it("fetches cover-id images at M for s and L for m, refusing missing images", async () => {
    const fetch = fakeFetch((url) =>
      url.includes("/b/id/404-") ? new Response("", { status: 404 }) : new Response(JPEG),
    );
    const fetcher = createOpenLibraryCoverFetcher({ fetch });
    await expect(fetcher.coverImage(2137711, "s")).resolves.toEqual({
      contentType: "image/jpeg",
      bytes: JPEG,
    });
    await fetcher.coverImage(2137711, "m");
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://covers.openlibrary.org/b/id/2137711-M.jpg?default=false",
      "https://covers.openlibrary.org/b/id/2137711-L.jpg?default=false",
    ]);
    await expect(fetcher.coverImage(404, "s")).resolves.toBeNull();
  });

  it("refuses a body that is not an accepted image, and HTTP errors", async () => {
    const gif = createOpenLibraryCoverFetcher({
      fetch: fakeFetch(() => new Response(new TextEncoder().encode("GIF89a"))),
    });
    await expect(gif.coverImage(1, "s")).rejects.toBeInstanceOf(CoverUpstreamError);
    const down = createOpenLibraryCoverFetcher({
      fetch: fakeFetch(() => new Response("", { status: 500 })),
    });
    await expect(down.coverImage(1, "s")).rejects.toBeInstanceOf(CoverUpstreamError);
  });
});

function claims(property: string, values: { value: string; rank?: string }[]) {
  return {
    claims: {
      [property]: values.map(({ value, rank }) => ({
        rank: rank ?? "normal",
        mainsnak: { datavalue: { value, type: "string" } },
      })),
    },
  };
}

describe("Wikidata poster fetcher", () => {
  it("reads P3383 and P18 with wbgetclaims", async () => {
    const fetch = fakeFetch((url) => {
      const params = new URL(url).searchParams;
      expect(params.get("action")).toBe("wbgetclaims");
      expect(params.get("entity")).toBe("Q132689");
      return json(
        params.get("property") === "P3383"
          ? claims("P3383", [{ value: "CasablancaPoster-Gold.jpg" }])
          : claims("P18", [{ value: "Bergman & Bogart Casablanca still.jpg" }]),
      );
    });
    const fetcher = createWikidataPosterFetcher({ fetch });
    await expect(fetcher.posterFiles("Q132689")).resolves.toEqual({
      poster: "CasablancaPoster-Gold.jpg",
      image: "Bergman & Bogart Casablanca still.jpg",
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/www\.wikidata\.org\/w\/api\.php\?/),
      expect.objectContaining({
        headers: expect.objectContaining({ "User-Agent": expect.stringMatching(/^Muni\//) }),
      }),
    );
  });

  it("prefers preferred claims, skips deprecated ones and GIF files", async () => {
    const fetch = fakeFetch((url) =>
      new URL(url).searchParams.get("property") === "P3383"
        ? json(
            claims("P3383", [
              { value: "Old.jpg", rank: "deprecated" },
              { value: "Normal.jpg" },
              { value: "Best.png", rank: "preferred" },
            ]),
          )
        : json(claims("P18", [{ value: "Animated.gif" }])),
    );
    const fetcher = createWikidataPosterFetcher({ fetch });
    await expect(fetcher.posterFiles("Q1")).resolves.toEqual({ poster: "Best.png", image: null });
  });

  it("answers no files for an entity without them or an unknown entity", async () => {
    const empty = createWikidataPosterFetcher({ fetch: fakeFetch(() => json({ claims: {} })) });
    await expect(empty.posterFiles("Q20856802")).resolves.toEqual({ poster: null, image: null });
    const missing = createWikidataPosterFetcher({
      fetch: fakeFetch(() => json({ error: { code: "no-such-entity" } })),
    });
    await expect(missing.posterFiles("Q999999999")).resolves.toEqual({ poster: null, image: null });
  });

  it("throws on API errors and HTTP errors", async () => {
    const throttled = createWikidataPosterFetcher({
      fetch: fakeFetch(() => json({ error: { code: "maxlag" } })),
    });
    await expect(throttled.posterFiles("Q1")).rejects.toBeInstanceOf(CoverUpstreamError);
    await expect(throttled.wikidataIdForImdb("tt0034583")).rejects.toBeInstanceOf(
      CoverUpstreamError,
    );
    const down = createWikidataPosterFetcher({ fetch: fakeFetch(() => json({}, 503)) });
    await expect(down.posterFiles("Q1")).rejects.toBeInstanceOf(CoverUpstreamError);
    const garbled = createWikidataPosterFetcher({ fetch: fakeFetch(() => new Response("<html>")) });
    await expect(garbled.posterFiles("Q1")).rejects.toBeInstanceOf(CoverUpstreamError);
  });

  it("finds the entity of an IMDb id with haswbstatement:P345", async () => {
    const fetch = fakeFetch((url) => {
      const params = new URL(url).searchParams;
      expect(params.get("srsearch")).toBe("haswbstatement:P345=tt0034583");
      return json({ query: { search: [{ title: "Q132689" }] } });
    });
    const fetcher = createWikidataPosterFetcher({ fetch });
    await expect(fetcher.wikidataIdForImdb("tt0034583")).resolves.toBe("Q132689");
    const none = createWikidataPosterFetcher({
      fetch: fakeFetch(() => json({ query: { search: [] } })),
    });
    await expect(none.wikidataIdForImdb("tt0000001")).resolves.toBeNull();
  });

  it("caches lookups for 30 days, and empty ones for 7 days", async () => {
    let now = T0;
    const cache = new InMemoryCatalogCacheRepository();
    const fetch = fakeFetch((url) =>
      new URL(url).searchParams.get("srsearch")?.endsWith("tt0034583")
        ? json({ query: { search: [{ title: "Q132689" }] } })
        : json({ query: { search: [] } }),
    );
    const fetcher = createWikidataPosterFetcher({ fetch, cache, now: () => now });
    await fetcher.wikidataIdForImdb("tt0034583");
    await fetcher.wikidataIdForImdb("tt9999999");
    now = new Date(T0.getTime() + 7 * DAY);
    await expect(fetcher.wikidataIdForImdb("tt0034583")).resolves.toBe("Q132689");
    await fetcher.wikidataIdForImdb("tt9999999");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("fetches Commons thumbnails through Special:FilePath at 180 and 360 px", async () => {
    const fetch = fakeFetch((url) =>
      url.includes("Missing") ? new Response("", { status: 404 }) : new Response(JPEG),
    );
    const fetcher = createWikidataPosterFetcher({ fetch });
    await expect(fetcher.posterImage("Bergman & Bogart still.jpg", "s")).resolves.toEqual({
      contentType: "image/jpeg",
      bytes: JPEG,
    });
    await fetcher.posterImage("Poster.jpg", "m");
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://commons.wikimedia.org/wiki/Special:FilePath/Bergman_%26_Bogart_still.jpg?width=180",
      "https://commons.wikimedia.org/wiki/Special:FilePath/Poster.jpg?width=360",
    ]);
    await expect(fetcher.posterImage("Missing.jpg", "s")).resolves.toBeNull();
    const down = createWikidataPosterFetcher({
      fetch: fakeFetch(() => new Response("", { status: 500 })),
    });
    await expect(down.posterImage("Poster.jpg", "s")).rejects.toBeInstanceOf(CoverUpstreamError);
  });

  it("keeps file names inside the Commons path", () => {
    expect(commonsFilePathUrl("https://commons.wikimedia.org", "../../x?y=1#z", 180)).toBe(
      "https://commons.wikimedia.org/wiki/Special:FilePath/..%2F..%2Fx%3Fy%3D1%23z?width=180",
    );
  });
});

describe("fixture cover fetchers", () => {
  it("answers a PNG for every key but the no-cover ones, without network", async () => {
    const { books, movies } = createFixtureCoverFetchers();
    await expect(books.coverIdsForIsbn("9782070612758")).resolves.toEqual([1]);
    await expect(books.coverIdsForIsbn(FIXTURE_NO_COVER.isbn)).resolves.toEqual([]);
    await expect(books.coverIdsForWork(FIXTURE_NO_COVER.work)).resolves.toEqual([]);
    await expect(books.coverIdsForWork("OL1W")).resolves.toEqual([1]);
    await expect(books.coverImage(FIXTURE_NO_COVER.olcover, "s")).resolves.toBeNull();
    const image = await books.coverImage(1, "s");
    expect(image?.contentType).toBe("image/png");
    expect(Array.from(image?.bytes.slice(0, 4) ?? [])).toEqual([0x89, 0x50, 0x4e, 0x47]);
    await expect(movies.posterFiles(FIXTURE_NO_COVER.qid)).resolves.toEqual({
      poster: null,
      image: null,
    });
    await expect(movies.posterFiles("Q20856802")).resolves.toMatchObject({
      poster: expect.any(String),
    });
    await expect(movies.wikidataIdForImdb(FIXTURE_NO_COVER.imdb)).resolves.toBeNull();
    await expect(movies.wikidataIdForImdb("tt3783958")).resolves.toBe("Q1");
    await expect(movies.posterImage("x.png", "m")).resolves.toMatchObject({
      contentType: "image/png",
    });
  });

  it("can simulate upstream latency", async () => {
    vi.useFakeTimers();
    try {
      const { books } = createFixtureCoverFetchers({ latencyMs: 500 });
      let done = false;
      const pending = books.coverIdsForWork("OL1W").then(() => (done = true));
      await vi.advanceTimersByTimeAsync(499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
