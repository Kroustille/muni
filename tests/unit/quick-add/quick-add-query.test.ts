import { describe, expect, it, vi } from "vitest";

import type { QuickAddCatalogPort } from "@/application/quick-add/quick-add-catalog";
import {
  availableChips,
  buildLibraryIndex,
  catalogKindsFor,
  catalogLimit,
  chipOffersIsbnScan,
  createCatalogSearch,
  detectIsbn,
  existingItemId,
  itemTypesForChip,
  localMatches,
  manualKindsFor,
  splitTrackQuery,
  type CatalogHit,
  type QuickAddSouvenirSummary,
} from "@/application/quick-add/quick-add-query";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

let counter = 0;
function item(input: Partial<NewItemInput> & Pick<NewItemInput, "type" | "title">): Item {
  counter += 1;
  return newItem({
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
    createdAt: `2026-01-${String(counter).padStart(2, "0")}T10:00:00.000Z`,
    ...input,
  });
}

function souvenir(
  title: string,
  extra: Partial<QuickAddSouvenirSummary> = {},
): QuickAddSouvenirSummary {
  counter += 1;
  return {
    id: `souvenir-${counter}`,
    title,
    occurredOn: "2026-11-08",
    createdAt: `2026-11-${String(counter % 28 || 1).padStart(2, "0")}T10:00:00.000Z`,
    deletedAt: null,
    ...extra,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeCatalog(overrides: Partial<QuickAddCatalogPort> = {}): QuickAddCatalogPort {
  return {
    searchBooks: vi.fn(async () => []),
    lookupIsbn: vi.fn(async () => null),
    searchMovies: vi.fn(async () => []),
    movieDetail: vi.fn(async () => null),
    searchArtists: vi.fn(async () => []),
    searchTracks: vi.fn(async () => []),
    ...overrides,
  };
}

const MBID_A = "0383dadf-2a4e-4d10-a46a-e9e041da8eb3";
const MBID_T = "9a3c7c1f-3f7b-4c8e-9d1a-2b5e6f7a8b9c";

const books = (count: number, prefix = "Livre") =>
  Array.from({ length: count }, (_, index) => ({
    isbn: `97820706127${String(index).padStart(2, "0")}`,
    title: `${prefix} ${index}`,
  }));

describe("chips and scope", () => {
  it("lists the eight chips, Idée second (021), Souvenir only when souvenirs are wired", () => {
    expect(availableChips({ souvenirs: true })).toEqual([
      "all",
      "idea",
      "book",
      "movie",
      "music",
      "recipe",
      "shopping",
      "souvenir",
    ]);
    expect(availableChips({ souvenirs: false })).not.toContain("souvenir");
  });

  it("maps chips to item types for local matches", () => {
    expect(itemTypesForChip("all")).toHaveLength(6);
    expect(itemTypesForChip("music")).toEqual(["music_artist", "music_track"]);
    expect(itemTypesForChip("souvenir")).toEqual([]);
  });

  it("offers the ISBN scanner under Tout and Livre only", () => {
    expect(chipOffersIsbnScan("all")).toBe(true);
    expect(chipOffersIsbnScan("book")).toBe(true);
    expect(chipOffersIsbnScan("movie")).toBe(false);
    expect(chipOffersIsbnScan("shopping")).toBe(false);
  });
});

describe("catalog kinds and limits", () => {
  it("searches catalogs from 3 characters only", () => {
    expect(catalogKindsFor("ja", "all")).toEqual([]);
    expect(catalogKindsFor("  ja  ", "all")).toEqual([]);
    expect(catalogKindsFor("jac", "all")).toEqual(["book", "movie", "music_artist", "music_track"]);
  });

  it("scopes kinds to the chip", () => {
    expect(catalogKindsFor("jacaranda", "book")).toEqual(["book"]);
    expect(catalogKindsFor("jacaranda", "movie")).toEqual(["movie"]);
    expect(catalogKindsFor("jacaranda", "music")).toEqual(["music_artist", "music_track"]);
    expect(catalogKindsFor("jacaranda", "recipe")).toEqual([]);
    expect(catalogKindsFor("jacaranda", "shopping")).toEqual([]);
    expect(catalogKindsFor("jacaranda", "souvenir")).toEqual([]);
  });

  it("limits Tout to 3 books, 3 films, 2 artists and 2 tracks; scoped chips to 8", () => {
    expect(catalogLimit("all", "book")).toBe(3);
    expect(catalogLimit("all", "movie")).toBe(3);
    expect(catalogLimit("all", "music_artist")).toBe(2);
    expect(catalogLimit("all", "music_track")).toBe(2);
    expect(catalogLimit("book", "book")).toBe(8);
    expect(catalogLimit("music", "music_track")).toBe(8);
  });

  it("only looks books up when the query is an ISBN", () => {
    expect(catalogKindsFor("978-2-07-061275-8", "all")).toEqual(["book"]);
    expect(catalogKindsFor("9782070612758", "book")).toEqual(["book"]);
    expect(catalogKindsFor("9782070612758", "movie")).toEqual([]);
  });
});

describe("detectIsbn", () => {
  it("normalizes valid ISBN-10 and ISBN-13 to ISBN-13", () => {
    expect(detectIsbn("9782070612758")).toBe("9782070612758");
    expect(detectIsbn("ISBN 978-2-07-061275-8")).toBe("9782070612758");
    expect(detectIsbn("2070612759")).toBe("9782070612758");
  });

  it("ignores titles, short numbers and bad checksums", () => {
    expect(detectIsbn("1984")).toBeNull();
    expect(detectIsbn("jacaranda")).toBeNull();
    expect(detectIsbn("9782070612759")).toBeNull();
    expect(detectIsbn("")).toBeNull();
  });
});

describe("manual rows", () => {
  it("offers every « Autre » row under Tout, souvenir first when wired, then idée (021)", () => {
    expect(manualKindsFor("lait", "all", { souvenirs: true })).toEqual([
      "souvenir",
      "idea",
      "shopping",
      "book",
      "movie",
      "recipe",
      "music_artist",
      "music_track",
    ]);
    expect(manualKindsFor("lait", "all", { souvenirs: false })[0]).toBe("idea");
  });

  it("shows only the chip's own manual row(s)", () => {
    expect(manualKindsFor("lait", "shopping", { souvenirs: true })).toEqual(["shopping"]);
    expect(manualKindsFor("Dune", "book", { souvenirs: true })).toEqual(["book"]);
    expect(manualKindsFor("Stromae", "music", { souvenirs: true })).toEqual([
      "music_artist",
      "music_track",
    ]);
    expect(manualKindsFor("Zénith", "souvenir", { souvenirs: true })).toEqual(["souvenir"]);
    expect(manualKindsFor("Zénith", "souvenir", { souvenirs: false })).toEqual([]);
  });

  it("has no manual row for an empty query, but one from the first character", () => {
    expect(manualKindsFor("   ", "all", { souvenirs: true })).toEqual([]);
    expect(manualKindsFor("l", "shopping", { souvenirs: true })).toEqual(["shopping"]);
  });

  it("splits « Titre - Artiste » for tracks", () => {
    expect(splitTrackQuery("Papaoutai - Stromae")).toEqual({
      title: "Papaoutai",
      artist: "Stromae",
    });
    expect(splitTrackQuery("Papaoutai — Stromae")).toEqual({
      title: "Papaoutai",
      artist: "Stromae",
    });
    expect(splitTrackQuery("Jean-Jacques")).toEqual({ title: "Jean-Jacques", artist: null });
  });
});

describe("localMatches", () => {
  const jacaranda = item({ type: "book", title: "Jacaranda", author: "Gaël Faye" });
  const petitPays = item({ type: "book", title: "Petit pays", author: "Gaël Faye" });
  const lait = item({ type: "shopping", title: "Lait demi-écrémé" });
  const film = item({ type: "movie", title: "Le Petit Prince" });
  const deleted = {
    ...item({ type: "book", title: "Jacaranda (supprimé)" }),
    deletedAt: "2026-02-01T00:00:00.000Z",
  };
  const concert = souvenir("Concert au Zénith", { place: "Paris" });
  const library = { items: [jacaranda, petitPays, lait, film, deleted], souvenirs: [concert] };

  it("starts at 2 characters, accent- and case-insensitive", () => {
    expect(localMatches("j", "all", library)).toEqual([]);
    expect(
      localMatches("JA", "all", library).map((m) => m.kind === "item" && m.item.title),
    ).toEqual(["Jacaranda"]);
    expect(localMatches("ecreme", "all", library)).toHaveLength(1);
  });

  it("never returns deleted items", () => {
    expect(localMatches("jacaranda", "all", library)).toHaveLength(1);
  });

  it("includes souvenirs under Tout and Souvenir, matched by title or place", () => {
    expect(localMatches("zenith", "all", library)).toEqual([
      { kind: "souvenir", souvenir: concert },
    ]);
    expect(localMatches("paris", "souvenir", library)).toEqual([
      { kind: "souvenir", souvenir: concert },
    ]);
    expect(localMatches("zenith", "book", library)).toEqual([]);
  });

  it("filters by the chip's types", () => {
    const matches = localMatches("petit", "movie", library);
    expect(matches).toEqual([{ kind: "item", item: film }]);
  });

  it("ranks title prefix before word prefix before secondary fields, at most 3", () => {
    const many = {
      items: [
        item({ type: "book", title: "Un faye inattendu" }),
        item({ type: "book", title: "Faye" }),
        item({ type: "book", title: "Lafayette" }),
        jacaranda,
      ],
      souvenirs: [],
    };
    const titles = localMatches("faye", "book", many).map((m) =>
      m.kind === "item" ? m.item.title : "",
    );
    expect(titles).toEqual(["Faye", "Un faye inattendu", "Lafayette"]);
    expect(localMatches("faye", "book", many, 10).at(-1)).toEqual({
      kind: "item",
      item: jacaranda,
    });
  });
});

describe("existing items", () => {
  const book = item({ type: "book", title: "Jacaranda", isbn: "9782246831761", workId: "OL1W" });
  const movie = item({ type: "movie", title: "Amélie", imdbId: "tt0211915" });
  const artist = item({ type: "music_artist", title: "Stromae", musicBrainzArtistId: MBID_A });
  const track = item({
    type: "music_track",
    title: "Papaoutai",
    artist: "Stromae",
    musicBrainzRecordingId: MBID_T,
  });
  const gone = {
    ...item({ type: "book", title: "Gone", isbn: "9782070612758" }),
    deletedAt: "2026-02-01T00:00:00.000Z",
  };
  const index = buildLibraryIndex([book, movie, artist, track, gone]);

  const hit = (result: CatalogHit) => existingItemId(result, index);

  it("matches books by ISBN or Open Library work", () => {
    expect(
      hit({ kind: "book", key: "b1", hit: { isbn: "978-2-246-83176-1", title: "Jacaranda" } }),
    ).toBe(book.id);
    expect(
      hit({
        kind: "book",
        key: "b2",
        hit: { isbn: "9782070360420", title: "Poche", workId: "OL1W" },
      }),
    ).toBe(book.id);
    expect(
      hit({ kind: "book", key: "b3", hit: { isbn: "9782070612758", title: "Gone" } }),
    ).toBeNull();
  });

  it("matches films by IMDb id and music by MusicBrainz ids", () => {
    expect(
      hit({
        kind: "movie",
        key: "m",
        hit: { wikidataId: "Q1", title: "Amélie", imdbId: "tt0211915", mediaKind: "film" },
      }),
    ).toBe(movie.id);
    expect(
      hit({
        kind: "movie",
        key: "m2",
        hit: { wikidataId: "Q2", title: "Autre", mediaKind: "film" },
      }),
    ).toBeNull();
    expect(
      hit({
        kind: "music_artist",
        key: "a",
        hit: { musicBrainzArtistId: MBID_A.toUpperCase(), name: "Stromae" },
      }),
    ).toBe(artist.id);
    expect(
      hit({
        kind: "music_track",
        key: "t",
        hit: { musicBrainzRecordingId: MBID_T, title: "Papaoutai", artist: "Stromae" },
      }),
    ).toBe(track.id);
    expect(
      hit({
        kind: "music_track",
        key: "t2",
        hit: { musicBrainzRecordingId: "not-an-id", title: "X", artist: "Y" },
      }),
    ).toBeNull();
  });
});

describe("createCatalogSearch", () => {
  it("searches the chip's kinds in parallel and applies the Tout limits", async () => {
    const catalog = fakeCatalog({
      searchBooks: vi.fn(async () => books(5)),
      searchMovies: vi.fn(async () => [
        { wikidataId: "Q1", title: "Jacaranda", mediaKind: "film" as const },
      ]),
      searchArtists: vi.fn(async () => [
        { musicBrainzArtistId: "a1", name: "A1" },
        { musicBrainzArtistId: "a2", name: "A2" },
        { musicBrainzArtistId: "a3", name: "A3" },
      ]),
    });
    const result = await createCatalogSearch(catalog).run("jacaranda", "all");
    expect(result?.hits.book).toHaveLength(3);
    expect(result?.hits.movie).toHaveLength(1);
    expect(result?.hits.music_artist.map((h) => h.key)).toEqual(["artist:a1", "artist:a2"]);
    expect(result?.hits.music_track).toEqual([]);
    expect(result?.failed).toEqual([]);
  });

  it("shows up to 8 hits for a scoped chip and skips other catalogs", async () => {
    const catalog = fakeCatalog({ searchBooks: vi.fn(async () => books(12)) });
    const result = await createCatalogSearch(catalog).run("livre", "book");
    expect(result?.hits.book).toHaveLength(8);
    expect(catalog.searchMovies).not.toHaveBeenCalled();
    expect(catalog.searchArtists).not.toHaveBeenCalled();
  });

  it("drops duplicate and malformed hits", async () => {
    const catalog = fakeCatalog({
      searchBooks: vi.fn(async () => [
        { isbn: "9782070612758", title: "A" },
        { isbn: "9782070612758", title: "A bis" },
        { isbn: "", title: "Sans ISBN" },
      ]),
    });
    const result = await createCatalogSearch(catalog).run("livre", "book");
    expect(result?.hits.book.map((h) => h.key)).toEqual(["book:9782070612758"]);
  });

  it("does not call catalogs below 3 characters", async () => {
    const catalog = fakeCatalog();
    const result = await createCatalogSearch(catalog).run("ja", "all");
    expect(result?.hits.book).toEqual([]);
    expect(catalog.searchBooks).not.toHaveBeenCalled();
  });

  it("reports failing providers without hiding the others", async () => {
    const catalog = fakeCatalog({
      searchBooks: vi.fn(async () => {
        throw new Error("provider_error");
      }),
      searchMovies: vi.fn(async () => [
        { wikidataId: "Q1", title: "Dune", mediaKind: "film" as const },
      ]),
    });
    const result = await createCatalogSearch(catalog).run("dune", "all");
    expect(result?.failed).toEqual(["book"]);
    expect(result?.hits.movie).toHaveLength(1);
  });

  it("looks an ISBN up instead of searching titles", async () => {
    const lookupIsbn = vi.fn(async () => ({ isbn: "9782070612758", title: "Le Petit Prince" }));
    const catalog = fakeCatalog({ lookupIsbn });
    const result = await createCatalogSearch(catalog).run("2070612759", "all");
    expect(lookupIsbn).toHaveBeenCalledWith("9782070612758", expect.any(AbortSignal));
    expect(catalog.searchBooks).not.toHaveBeenCalled();
    expect(result?.hits.book.map((h) => h.hit.title)).toEqual(["Le Petit Prince"]);
    // The whole record is there: adding it asks the catalog nothing more.
    expect(result?.hits.book[0]?.full).toBe(true);
  });

  it("leaves a title search hit to be completed when it is added", async () => {
    const catalog = fakeCatalog({ searchBooks: vi.fn(async () => books(1)) });
    const result = await createCatalogSearch(catalog).run("livre", "book");
    expect(result?.hits.book[0]?.full).toBeUndefined();
  });

  it("returns an empty book group when the ISBN is unknown", async () => {
    const result = await createCatalogSearch(fakeCatalog()).run("9782070612758", "book");
    expect(result?.hits.book).toEqual([]);
    expect(result?.failed).toEqual([]);
  });

  it("discards a stale response when a newer query was started", async () => {
    const slow = deferred<{ isbn: string; title: string }[]>();
    const searchBooks = vi.fn((query: string) =>
      query === "petit"
        ? slow.promise
        : Promise.resolve([{ isbn: "9782070612758", title: "Le Petit Prince" }]),
    );
    const search = createCatalogSearch(fakeCatalog({ searchBooks }));
    const older = search.run("petit", "book");
    const newer = await search.run("petit prince", "book");
    slow.resolve([]);
    expect(await older).toBeNull();
    expect(newer?.hits.book.map((h) => h.hit.title)).toEqual(["Le Petit Prince"]);
  });

  it("aborts the previous request and resolves null after cancel", async () => {
    const slow = deferred<never[]>();
    let signal: AbortSignal | undefined;
    const searchBooks = vi.fn((_query: string, s?: AbortSignal) => {
      signal = s;
      return slow.promise;
    });
    const search = createCatalogSearch(fakeCatalog({ searchBooks }));
    const pending = search.run("dune", "book");
    search.cancel();
    expect(signal?.aborted).toBe(true);
    slow.reject(new Error("aborted"));
    expect(await pending).toBeNull();
  });
});
