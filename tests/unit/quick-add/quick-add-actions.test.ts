import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import {
  createQuickAddActions,
  DETAIL_PATIENCE_MS,
  QuickAddInputError,
  statusChoicesFor,
  type AddedItem,
  type QuickAddSouvenirPort,
} from "@/application/quick-add/quick-add-actions";
import type { QuickAddCatalogPort } from "@/application/quick-add/quick-add-catalog";
import { createQuickAdd } from "@/application/quick-add/quick-add";
import { createShoppingAdd } from "@/application/shopping/shopping-add";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** 2026-12-09 23:30 UTC = 10 December 00:30 in Paris. */
const NOW = Date.parse("2026-12-09T23:30:00.000Z");
const MBID_A = "0383dadf-2a4e-4d10-a46a-e9e041da8eb3";
const MBID_T = "9a3c7c1f-3f7b-4c8e-9d1a-2b5e6f7a8b9c";

function setup(
  options: { souvenirs?: QuickAddSouvenirPort; catalog?: Partial<QuickAddCatalogPort> } = {},
) {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  const catalog = {
    lookupIsbn: vi.fn(async () => null),
    movieDetail: vi.fn(async () => null),
    ...options.catalog,
  };
  const actions = createQuickAddActions({
    items,
    catalog,
    souvenirs: options.souvenirs,
    now: () => NOW,
  });
  return { repository, items, catalog, actions };
}

let ctx: ReturnType<typeof setup>;

beforeEach(async () => {
  ctx = setup();
  await ctx.repository.meta.set("deviceId", "device-a");
});

describe("catalog adds", () => {
  it("adds a book with its default status from the full ISBN record, then one status write", async () => {
    ctx = setup({
      catalog: {
        lookupIsbn: vi.fn(async () => ({
          isbn: "9782246831761",
          title: "Jacaranda",
          author: "Gaël Faye",
          publisher: "Grasset",
          publicationYear: 2024,
          pageCount: 288,
          workId: "OL1W",
        })),
      },
    });
    const added = await ctx.actions.addCatalogHit({
      kind: "book",
      key: "book:9782246831761",
      hit: { isbn: "9782246831761", title: "Jacaranda", author: "Gaël Faye" },
    });
    expect(added).toMatchObject({ target: "item", itemType: "book", status: "to_read" });
    const stored = await ctx.repository.get(added.id);
    expect(stored).toMatchObject({ publisher: "Grasset", pageCount: 288, workId: "OL1W" });

    const updated = await ctx.actions.setStatus(added, "read");
    expect(updated.status).toBe("read");
    expect((await ctx.repository.get(added.id))?.status).toBe("read");
  });

  it("falls back to the search hit when the ISBN record cannot be fetched", async () => {
    ctx = setup({
      catalog: {
        lookupIsbn: vi.fn(async () => {
          throw new Error("network");
        }),
      },
    });
    const added = await ctx.actions.addCatalogHit({
      kind: "book",
      key: "book:9782070612758",
      hit: { isbn: "9782070612758", title: "Le Petit Prince", author: "Antoine de Saint-Exupéry" },
    });
    expect((await ctx.repository.get(added.id))?.author).toBe("Antoine de Saint-Exupéry");
  });

  it("saves a book found by its ISBN at once, without asking the catalog again", async () => {
    const added = await ctx.actions.addCatalogHit({
      kind: "book",
      key: "book:9782246831761",
      hit: { isbn: "9782246831761", title: "Jacaranda", author: "Gaël Faye", pageCount: 288 },
      full: true,
    });
    expect(ctx.catalog.lookupIsbn).not.toHaveBeenCalled();
    expect(await ctx.repository.get(added.id)).toMatchObject({
      title: "Jacaranda",
      pageCount: 288,
    });
  });

  describe("a catalog that never answers", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("a book and a film are saved from the search hit after a few seconds", async () => {
      const never = () => new Promise<never>(() => {});
      let aborted: AbortSignal | undefined;
      ctx = setup({
        catalog: {
          lookupIsbn: vi.fn((_isbn: string, signal?: AbortSignal) => {
            aborted = signal;
            return never();
          }),
          movieDetail: vi.fn(never),
        },
      });
      const book = ctx.actions.addCatalogHit({
        kind: "book",
        key: "b",
        hit: { isbn: "9782070612758", title: "Le Petit Prince" },
      });
      const film = ctx.actions.addCatalogHit({
        kind: "movie",
        key: "m",
        hit: { wikidataId: "Q2", title: "Amélie", mediaKind: "film" },
      });
      await vi.advanceTimersByTimeAsync(DETAIL_PATIENCE_MS);
      expect((await book).title).toBe("Le Petit Prince");
      expect((await film).title).toBe("Amélie");
      expect(aborted?.aborted).toBe(true);
    });
  });

  it("does not duplicate a book already in the library (same ISBN)", async () => {
    const hit = {
      kind: "book" as const,
      key: "b",
      hit: { isbn: "9782070612758", title: "Le Petit Prince" },
    };
    const first = await ctx.actions.addCatalogHit(hit);
    const second = await ctx.actions.addCatalogHit(hit);
    expect(second.id).toBe(first.id);
    expect(await ctx.repository.query({ type: "book" })).toHaveLength(1);
  });

  it("adds a series with its catalog detail and offers series statuses", async () => {
    ctx = setup({
      catalog: {
        movieDetail: vi.fn(async () => ({
          wikidataId: "Q1",
          title: "Dix pour cent",
          mediaKind: "series" as const,
          synopsis: "Agents d'acteurs.",
          director: "Cédric Klapisch",
          cast: ["Camille Cottin"],
        })),
      },
    });
    const added = await ctx.actions.addCatalogHit({
      kind: "movie",
      key: "movie:Q1",
      hit: {
        wikidataId: "Q1",
        title: "Dix pour cent",
        mediaKind: "series",
        imdbId: "tt4299972",
        releaseYear: 2015,
      },
    });
    expect(added).toMatchObject({ itemType: "movie", status: "to_watch", mediaKind: "series" });
    expect(statusChoicesFor(added)).toEqual(["to_watch", "in_progress", "watched"]);
    expect(await ctx.repository.get(added.id)).toMatchObject({
      synopsis: "Agents d'acteurs.",
      director: "Cédric Klapisch",
      imdbId: "tt4299972",
    });
  });

  it("marks a film watched today (Paris) and clears the date when moved back", async () => {
    const added = await ctx.actions.addCatalogHit({
      kind: "movie",
      key: "movie:Q2",
      hit: { wikidataId: "Q2", title: "Amélie", mediaKind: "film" },
    });
    expect(statusChoicesFor(added)).toEqual(["to_watch", "watched"]);
    await ctx.actions.setStatus(added, "watched");
    expect((await ctx.repository.get(added.id))?.watchedAt).toBe("2026-12-10");
    await ctx.actions.setStatus(added, "to_watch");
    expect((await ctx.repository.get(added.id))?.watchedAt).toBeNull();
  });

  it("« Terminé quand ? »: Lu is today by default, then another day or « Je ne sais plus »", async () => {
    const added = await ctx.actions.addManual("book", "L'Étranger");
    const read = await ctx.actions.setStatus(added as AddedItem, "read");
    expect(read.finish).toEqual({ kind: "today" });
    expect(await ctx.repository.get(added.id)).toMatchObject({
      finishedOn: "2026-12-10",
      finishDateUnknown: false,
    });

    const old = await ctx.actions.setFinishDate(read, { kind: "date", date: "2019-03-12" });
    expect(old.finish).toEqual({ kind: "date", date: "2019-03-12" });
    expect((await ctx.repository.get(added.id))?.finishedOn).toBe("2019-03-12");

    const someday = await ctx.actions.setFinishDate(old, { kind: "unknown" });
    expect(someday.finish).toEqual({ kind: "unknown" });
    expect(await ctx.repository.get(added.id)).toMatchObject({
      status: "read",
      finishedOn: null,
      finishDateUnknown: true,
    });

    const back = await ctx.actions.setStatus(someday, "reading");
    expect(back.finish).toBeNull();
    expect(await ctx.repository.get(added.id)).toMatchObject({
      finishedOn: null,
      finishDateUnknown: false,
    });
  });

  it("« Vu quand ? » records « Je ne sais plus » on a film without a watch day", async () => {
    const added = await ctx.actions.addCatalogHit({
      kind: "movie",
      key: "movie:Q3",
      hit: { wikidataId: "Q3", title: "Le Mépris", mediaKind: "film" },
    });
    const watched = await ctx.actions.setStatus(added, "watched");
    await ctx.actions.setFinishDate(watched, { kind: "unknown" });
    expect(await ctx.repository.get(added.id)).toMatchObject({
      status: "watched",
      watchedAt: null,
      finishDateUnknown: true,
    });
  });

  it("adds music artists and tracks from MusicBrainz hits", async () => {
    const artist = await ctx.actions.addCatalogHit({
      kind: "music_artist",
      key: "artist",
      hit: { musicBrainzArtistId: MBID_A, name: "Stromae" },
    });
    const track = await ctx.actions.addCatalogHit({
      kind: "music_track",
      key: "track",
      hit: {
        musicBrainzRecordingId: MBID_T,
        title: "Papaoutai",
        artist: "Stromae",
        releaseYear: 2013,
      },
    });
    expect(artist).toMatchObject({ itemType: "music_artist", status: null });
    expect(statusChoicesFor(artist)).toEqual([]);
    expect(track).toMatchObject({ itemType: "music_track", status: "to_listen" });
    expect(statusChoicesFor(track)).toEqual(["to_listen", "listened"]);
    expect((await ctx.repository.get(track.id))?.artist).toBe("Stromae");
  });
});

describe("title-only adds", () => {
  it.each([
    ["book", "Dune", "to_read"],
    ["movie", "Interstellar", "to_watch"],
    ["shopping", "Lait", null],
    ["music_artist", "Stromae", null],
  ] as const)("adds a %s with title only", async (kind, title, status) => {
    const added = await ctx.actions.addManual(kind, `  ${title}  `);
    expect(added).toMatchObject({ target: "item", itemType: kind, status, title });
    expect((await ctx.repository.get(added.id))?.title).toBe(title);
  });

  it("adds a recipe through the recipe use case", async () => {
    const added = await ctx.actions.addManual("recipe", "Crêpes");
    const stored = await ctx.repository.get(added.id);
    expect(stored).toMatchObject({ type: "recipe", title: "Crêpes", cookbookId: null });
  });

  it("chains several shopping items, one write each", async () => {
    await ctx.actions.addManual("shopping", "lait");
    await ctx.actions.addManual("shopping", "œufs");
    await ctx.actions.addManual("shopping", "pain");
    const titles = (await ctx.repository.query({ type: "shopping" })).map((row) => row.title);
    expect(titles.sort()).toEqual(["lait", "pain", "œufs"]);
  });

  it("reads a course's quantity, and merges a second add through the shopping port (025)", async () => {
    const shopping = createShoppingAdd({
      items: ctx.items,
      listShopping: () => ctx.repository.query({ type: "shopping", includeDeleted: true }),
    });
    const actions = createQuickAddActions({
      items: ctx.items,
      shopping,
      catalog: ctx.catalog,
      now: () => NOW,
    });
    const first = await actions.addManual("shopping", "2 kg pommes");
    expect(first).toMatchObject({
      itemType: "shopping",
      title: "pommes",
      outcome: "created",
      label: { name: "pommes", quantity: { hundredths: 200, unit: "kg", note: null } },
      undo: null,
    });
    const second = await actions.addShopping("pommes", { hundredths: 50, unit: "kg", note: null });
    expect(second).toMatchObject({
      id: first.id,
      outcome: "merged",
      label: { name: "pommes", quantity: { hundredths: 50, unit: "kg", note: null } },
      total: { hundredths: 250, unit: "kg", note: null },
      undo: { itemId: first.id, checked: false },
    });
    await expect(actions.addShopping("   ")).rejects.toBeInstanceOf(QuickAddInputError);
  });

  it("keeps a number that is not a quantity in a course's name (025 FR-014)", async () => {
    const added = await ctx.actions.addShopping("Pastis 51");
    expect(added).toMatchObject({ title: "Pastis 51", outcome: "created" });
    expect((await ctx.repository.get(added.id))?.quantity).toBeNull();
  });

  it("needs an artist for a track: from « Titre - Artiste » or the extra field", async () => {
    await expect(ctx.actions.addManual("music_track", "Papaoutai")).rejects.toBeInstanceOf(
      QuickAddInputError,
    );
    const split = await ctx.actions.addManual("music_track", "Papaoutai - Stromae");
    expect(await ctx.repository.get(split.id)).toMatchObject({
      title: "Papaoutai",
      artist: "Stromae",
    });
    const explicit = await ctx.actions.addManual("music_track", "Alors on danse", {
      artist: "Stromae",
    });
    expect(await ctx.repository.get(explicit.id)).toMatchObject({
      title: "Alors on danse",
      artist: "Stromae",
    });
  });

  it("rejects an empty title", async () => {
    await expect(ctx.actions.addManual("book", "   ")).rejects.toMatchObject({
      code: "empty_title",
    });
  });
});

describe("souvenirs", () => {
  it("creates a souvenir dated today in Paris through the 015 use case", async () => {
    const createSouvenir = vi.fn(async () => ({ id: "souvenir-1" }));
    ctx = setup({ souvenirs: { createSouvenir } });
    const added = await ctx.actions.addManual("souvenir", "Concert au Zénith");
    expect(createSouvenir).toHaveBeenCalledWith({
      title: "Concert au Zénith",
      occurredOn: "2026-12-10",
    });
    expect(added).toEqual({ target: "souvenir", id: "souvenir-1", title: "Concert au Zénith" });
  });

  it("refuses souvenirs when the use case is not wired", async () => {
    await expect(ctx.actions.addManual("souvenir", "Concert")).rejects.toMatchObject({
      code: "souvenirs_unavailable",
    });
  });
});

describe("createQuickAdd", () => {
  function catalog(): QuickAddCatalogPort {
    return {
      searchBooks: vi.fn(async () => []),
      lookupIsbn: vi.fn(async () => null),
      searchMovies: vi.fn(async () => []),
      movieDetail: vi.fn(async () => null),
      searchArtists: vi.fn(async () => []),
      searchTracks: vi.fn(async () => []),
    };
  }

  it("loads active items and souvenirs and reports whether souvenirs are enabled", async () => {
    const items = {
      ...ctx.items,
      listItems: () => ctx.repository.query(),
      subscribe: (listener: () => void) => ctx.repository.subscribe(listener),
    };
    const off = vi.fn();
    const quickAdd = createQuickAdd({
      items,
      catalog: catalog(),
      now: () => NOW,
      souvenirs: {
        createSouvenir: async () => ({ id: "s" }),
        listSouvenirs: async () => [
          { id: "s1", title: "Concert", occurredOn: "2026-11-08", deletedAt: null },
          {
            id: "s2",
            title: "Supprimé",
            occurredOn: "2026-11-08",
            deletedAt: "2026-11-09T00:00:00.000Z",
          },
        ],
        subscribe: () => off,
      },
    });
    await quickAdd.actions.addManual("book", "Dune");
    const library = await quickAdd.loadLibrary();
    expect(quickAdd.souvenirsEnabled).toBe(true);
    expect(library.items.map((row) => row.title)).toEqual(["Dune"]);
    expect(library.souvenirs.map((row) => row.id)).toEqual(["s1"]);

    const listener = vi.fn();
    const unsubscribe = quickAdd.subscribeLibrary(listener);
    await quickAdd.actions.addManual("book", "Hypérion");
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    expect(off).toHaveBeenCalled();
    expect(quickAdd.createCatalogSearch()).toHaveProperty("run");
  });

  it("disables souvenirs without the port", async () => {
    const quickAdd = createQuickAdd({
      items: { ...ctx.items, listItems: async () => [], subscribe: () => () => undefined },
      catalog: catalog(),
      now: () => NOW,
    });
    expect(quickAdd.souvenirsEnabled).toBe(false);
    expect((await quickAdd.loadLibrary()).souvenirs).toEqual([]);
  });
});
