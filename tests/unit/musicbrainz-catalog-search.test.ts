import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { createMusicBrainzCatalogSearch } from "@/adapters/musicbrainz/music-catalog-search";
import { MusicCatalogSearchError } from "@/application/ports/music-catalog-search";
import { InMemoryCatalogCacheRepository } from "../helpers/in-memory-catalog-cache-repository";

// Fixtures are trimmed copies of live MusicBrainz ws/2 search responses (2026-12-09):
// same field names and nesting, fewer fields and entries.
const FIXTURES = join(process.cwd(), "tests/fixtures/musicbrainz");
const API = "https://mb.test/ws/2";

function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}

function fixtureFetch(name: string) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    Response.json(loadFixture(name)),
  );
}

function requestedUrl(fetchFn: ReturnType<typeof fixtureFetch>, call = 0): URL {
  return new URL(String(fetchFn.mock.calls[call][0]));
}

describe("MusicBrainz catalog search", () => {
  describe("artists", () => {
    it("maps the artist search response", async () => {
      const fetchFn = fixtureFetch("artist-search-justice.json");
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      const hits = await catalog.searchArtists("Justice");

      const url = requestedUrl(fetchFn);
      expect(url.pathname).toBe("/ws/2/artist");
      expect(url.searchParams.get("query")).toBe("Justice");
      expect(url.searchParams.get("fmt")).toBe("json");
      expect(url.searchParams.get("limit")).toBe("20");
      expect(hits).toEqual([
        {
          musicBrainzArtistId: "860b2707-6153-4e3a-aa57-74d2b42c55b5",
          name: "Justice",
          disambiguation: "French electro house, Gaspard Augé & Xavier de Rosnay",
        },
        {
          musicBrainzArtistId: "444f2191-8841-440e-bbc1-6fd564893946",
          name: "Justice",
          disambiguation: "drum & bass producer Anthony Bowes",
        },
        {
          musicBrainzArtistId: "9101e9de-1419-4e22-89ee-2737b7729653",
          name: "Justice",
          disambiguation: "Thrash/death metal band from Franconia, Germany",
        },
      ]);
    });

    it("leaves disambiguation out when MusicBrainz has none", async () => {
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fixtureFetch("artist-search-stromae.json"),
        apiBase: API,
      });
      const [hit] = await catalog.searchArtists("Stromae");
      expect(hit).toStrictEqual({
        musicBrainzArtistId: "ab2528d9-719f-4261-8098-21849222a0f2",
        name: "Stromae",
      });
    });

    it("escapes Lucene syntax so -M- is searched, not negated", async () => {
      const fetchFn = fixtureFetch("artist-search-stromae.json");
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      await catalog.searchArtists("  -M- ");
      expect(requestedUrl(fetchFn).searchParams.get("query")).toBe("\\-M\\-");
    });

    it("uses the cache on repeated queries", async () => {
      const fetchFn = fixtureFetch("artist-search-justice.json");
      const now = new Date("2026-01-01T00:00:00.000Z");
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fetchFn,
        cache: new InMemoryCatalogCacheRepository(),
        apiBase: API,
        now: () => now,
      });
      await catalog.searchArtists("Justice");
      const again = await catalog.searchArtists("justice");
      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(again).toHaveLength(3);
    });

    it("does not cache an empty result", async () => {
      const fetchFn = vi.fn(async () =>
        Response.json({ created: "2026-12-09T12:00:00.000Z", count: 0, offset: 0, artists: [] }),
      );
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fetchFn,
        cache: new InMemoryCatalogCacheRepository(),
        apiBase: API,
      });
      expect(await catalog.searchArtists("zzzz")).toEqual([]);
      expect(await catalog.searchArtists("zzzz")).toEqual([]);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });
  });

  describe("recordings", () => {
    it("asks for a wide page so the right recording is in it, then ranks and merges", async () => {
      const fetchFn = fixtureFetch("recording-search-get-lucky.json");
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      const hits = await catalog.searchRecordings("Get Lucky");

      const url = requestedUrl(fetchFn);
      expect(url.pathname).toBe("/ws/2/recording");
      expect(url.searchParams.get("query")).toBe("Get Lucky");
      expect(url.searchParams.get("limit")).toBe("100");
      // Every fixture recording scores 100; the one on most releases (35) is the original.
      expect(hits).toEqual([
        {
          musicBrainzRecordingId: "744787e9-444c-4494-a544-7640dafc0e9d",
          title: "Get Lucky",
          artist: "Daft Punk feat. Pharrell Williams",
          album: "Get Lucky (radio edit)",
          releaseYear: 2013,
        },
        {
          musicBrainzRecordingId: "f45ac4ad-bfd0-49aa-bf13-8a0d33a01c90",
          title: "Get Lucky",
          artist: "Mark Knopfler",
          album: "Get Lucky",
          releaseYear: 2009,
        },
        {
          musicBrainzRecordingId: "b71f6895-a435-49ec-8eba-a67115495e6f",
          title: "Get Lucky",
          artist: "New Young Pony Club",
          album: "Fantastic Playroom",
          releaseYear: 2006,
        },
        {
          musicBrainzRecordingId: "78d47bf0-cea1-4336-b39a-0962a69370d7",
          title: "Get Lucky",
          artist: "Linda Lawley & Danny Pelfrey",
          album: "Blues Attack",
        },
        {
          musicBrainzRecordingId: "586b8e62-5a26-46f9-a2ba-017c26676058",
          title: "Get Lucky",
          artist: "Beats Antique feat. Charles Butler",
          album: "Get Lucky",
          releaseYear: 2013,
        },
        {
          musicBrainzRecordingId: "97c21330-5552-41db-ba0d-249f4c833267",
          title: "Get Lucky",
          artist: "Daft Punk",
          album: "Piece by Piece Full Soundtrack",
          releaseYear: 2024,
        },
      ]);
    });

    it("applies the caller's limit after ranking", async () => {
      const fetchFn = fixtureFetch("recording-search-get-lucky.json");
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      const hits = await catalog.searchRecordings("Get Lucky", 2);
      expect(requestedUrl(fetchFn).searchParams.get("limit")).toBe("100");
      expect(hits.map((hit) => hit.artist)).toEqual([
        "Daft Punk feat. Pharrell Williams",
        "Mark Knopfler",
      ]);
    });

    it("drops recordings without an artist credit", async () => {
      const fetchFn = vi.fn(async () =>
        Response.json({
          created: "2026-12-09T12:00:00.000Z",
          count: 2,
          offset: 0,
          recordings: [
            { id: "00000000-0000-4000-8000-000000000001", score: 100, title: "Untitled" },
            {
              id: "00000000-0000-4000-8000-000000000002",
              score: 90,
              title: "Formidable",
              "artist-credit": [{ name: "Stromae", artist: { name: "Stromae" } }],
              releases: [],
            },
          ],
        }),
      );
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      const hits = await catalog.searchRecordings("Formidable");
      expect(hits).toEqual([
        {
          musicBrainzRecordingId: "00000000-0000-4000-8000-000000000002",
          title: "Formidable",
          artist: "Stromae",
        },
      ]);
    });

    it("escapes Lucene syntax in track titles", async () => {
      const fetchFn = fixtureFetch("recording-search-get-lucky.json");
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      await catalog.searchRecordings("Hey! (Remix)");
      expect(requestedUrl(fetchFn).searchParams.get("query")).toBe("Hey\\! \\(Remix\\)");
    });

    it("ignores results cached before the artist-credit fix", async () => {
      const cache = new InMemoryCatalogCacheRepository();
      const now = new Date("2026-12-09T12:00:00.000Z");
      await cache.upsert({
        provider: "musicbrainz",
        cacheKey: "recording-search:get lucky:20",
        payload: [
          {
            musicBrainzRecordingId: "744787e9-444c-4494-a544-7640dafc0e9d",
            title: "Get Lucky",
            artist: "feat. Daft PunkPharrell Williams",
          },
        ],
        fetchedAt: now,
      });
      const fetchFn = fixtureFetch("recording-search-get-lucky.json");
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fetchFn,
        cache,
        apiBase: API,
        now: () => now,
      });
      const [top] = await catalog.searchRecordings("Get Lucky");
      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(top.artist).toBe("Daft Punk feat. Pharrell Williams");
    });

    it("does not cache an empty result", async () => {
      const fetchFn = vi.fn(async () =>
        Response.json({ created: "2026-12-09T12:00:00.000Z", count: 0, offset: 0, recordings: [] }),
      );
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fetchFn,
        cache: new InMemoryCatalogCacheRepository(),
        apiBase: API,
      });
      await catalog.searchRecordings("zzzz");
      await catalog.searchRecordings("zzzz");
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });
  });

  describe("failures", () => {
    it("reports a rejected request as a catalog error and caches nothing", async () => {
      const cache = new InMemoryCatalogCacheRepository();
      const upsert = vi.spyOn(cache, "upsert");
      const fetchFn = vi.fn(async () => new Response("bad", { status: 400 }));
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, cache, apiBase: API });
      await expect(catalog.searchRecordings("Get Lucky")).rejects.toBeInstanceOf(
        MusicCatalogSearchError,
      );
      expect(upsert).not.toHaveBeenCalled();
    });

    it("reports a timeout as a catalog error", async () => {
      const fetchFn = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      );
      const catalog = createMusicBrainzCatalogSearch({
        fetch: fetchFn as unknown as typeof fetch,
        apiBase: API,
        timeoutMs: 20,
      });
      await expect(catalog.searchArtists("Stromae")).rejects.toBeInstanceOf(
        MusicCatalogSearchError,
      );
    });

    it("reports an unreadable body as a catalog error", async () => {
      const fetchFn = vi.fn(async () => new Response("<html>busy</html>", { status: 200 }));
      const catalog = createMusicBrainzCatalogSearch({ fetch: fetchFn, apiBase: API });
      await expect(catalog.searchArtists("Stromae")).rejects.toBeInstanceOf(
        MusicCatalogSearchError,
      );
    });
  });
});
