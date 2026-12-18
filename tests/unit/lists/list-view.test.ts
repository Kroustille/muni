import { describe, expect, it } from "vitest";

import {
  EMPTY_LIST_FILTERS,
  activeFilterCount,
  advanceAction,
  applyListFilters,
  buildListGroups,
  defaultListTab,
  filterOptionsFor,
  finishedOn,
  isListTabId,
  itemsInTab,
  listTabsFor,
  nextStatus,
  rowIndicator,
  rowMetaParts,
  statusChangePatch,
  statusOptionsFor,
  type ListFilters,
} from "@/application/lists/list-view";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

let counter = 0;

function item(
  input: Partial<NewItemInput> & Pick<NewItemInput, "type">,
  extra: Partial<Item> = {},
) {
  counter += 1;
  const base = newItem({
    id: `00000000-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`,
    title: `Item ${counter}`,
    createdAt: `2026-01-${String((counter % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
    ...(input.type === "music_track" ? { artist: "Artiste" } : {}),
    ...input,
  });
  return { ...base, ...extra } as Item;
}

const book = (input: Partial<NewItemInput> = {}, extra: Partial<Item> = {}) =>
  item({ type: "book", ...input }, extra);
const movie = (input: Partial<NewItemInput> = {}, extra: Partial<Item> = {}) =>
  item({ type: "movie", mediaKind: "film", ...input }, extra);
const series = (input: Partial<NewItemInput> = {}, extra: Partial<Item> = {}) =>
  item({ type: "movie", mediaKind: "series", ...input }, extra);

const sortDateDesc = { field: "date", order: "desc" } as const;

describe("listTabsFor", () => {
  it("gives books En cours · À lire · Lus · Pas chez moi · Tous", () => {
    expect(listTabsFor("book").map((tab) => tab.id)).toEqual([
      "reading",
      "to_read",
      "read",
      "not_owned",
      "all",
    ]);
    expect(listTabsFor("book")[0]!.statuses).toEqual(["reading", "paused"]);
  });

  it("gives films et séries En cours · À voir · Vus · Tous", () => {
    expect(listTabsFor("movie").map((tab) => tab.id)).toEqual([
      "in_progress",
      "to_watch",
      "watched",
      "all",
    ]);
    expect(listTabsFor("movie")[0]!.statuses).toEqual(["in_progress", "paused"]);
  });

  it("gives morceaux À écouter · Écoutés · Tous", () => {
    expect(listTabsFor("music_track").map((tab) => tab.id)).toEqual([
      "to_listen",
      "listened",
      "all",
    ]);
  });

  it("gives artists, recipes and shopping no tabs", () => {
    expect(listTabsFor("music_artist")).toEqual([]);
    expect(listTabsFor("recipe")).toEqual([]);
    expect(listTabsFor("shopping")).toEqual([]);
  });

  it("validates stored tab ids against the type", () => {
    expect(isListTabId("book", "read")).toBe(true);
    expect(isListTabId("book", "watched")).toBe(false);
    expect(isListTabId("book", null)).toBe(false);
    expect(isListTabId("recipe", "all")).toBe(false);
  });
});

describe("itemsInTab", () => {
  it("keeps the tab statuses and treats a missing status as the default one", () => {
    const toRead = book({ status: "to_read" });
    const reading = book({ status: "reading" });
    const paused = book({ status: "paused" });
    const noStatus = book({}, { status: null });
    const items = [toRead, reading, paused, noStatus];
    expect(itemsInTab("book", items, "reading")).toEqual([reading, paused]);
    expect(itemsInTab("book", items, "to_read")).toEqual([toRead, noStatus]);
    expect(itemsInTab("book", items, "all")).toEqual(items);
    expect(itemsInTab("recipe", [item({ type: "recipe" })], null)).toHaveLength(1);
  });
});

describe("defaultListTab", () => {
  it("returns null for lists without tabs", () => {
    expect(defaultListTab("recipe", [], null)).toBeNull();
  });

  it("prefers the tab remembered on this device", () => {
    expect(defaultListTab("book", [book({ status: "reading" })], "read")).toBe("read");
  });

  it("ignores a remembered value that is not a tab of this list", () => {
    expect(defaultListTab("book", [book({ status: "reading" })], "watched")).toBe("reading");
  });

  it("falls back to the first non-empty tab", () => {
    expect(defaultListTab("book", [book({ status: "read" })], null)).toBe("read");
    expect(defaultListTab("movie", [movie({ status: "to_watch" })], null)).toBe("to_watch");
  });

  it("shows everything while the list is empty so new items appear", () => {
    expect(defaultListTab("book", [], null)).toBe("all");
  });
});

describe("finishedOn", () => {
  it("uses the read stamp of a book, then its status stamp", () => {
    expect(
      finishedOn(
        book({ status: "read" }, { fieldsUpdatedAt: { read: "2026-11-03T09:00:00.000Z" } }),
        "Europe/Paris",
      ),
    ).toBe("2026-11-03");
    expect(
      finishedOn(
        book({ status: "read" }, { fieldsUpdatedAt: { status: "2026-10-31T23:30:00.000Z" } }),
        "Europe/Paris",
      ),
    ).toBe("2026-11-01");
  });

  it("uses the watched date of a film", () => {
    expect(finishedOn(movie({ status: "watched", watchedAt: "2026-03-15" }), "Europe/Paris")).toBe(
      "2026-03-15",
    );
  });

  it("uses a book's explicit finish day and shows none for an unknown day", () => {
    const stamps = { fieldsUpdatedAt: { read: "2026-12-09T09:00:00.000Z" } };
    expect(
      finishedOn(book({ status: "read", finishedOn: "2019-03-12" }, stamps), "Europe/Paris"),
    ).toBe("2019-03-12");
    expect(
      finishedOn(book({ status: "read", finishDateUnknown: true }, stamps), "Europe/Paris"),
    ).toBeNull();
    expect(
      finishedOn(movie({ status: "watched", finishDateUnknown: true }, stamps), "Europe/Paris"),
    ).toBeNull();
  });

  it("returns null when the item is not finished or has no stamp", () => {
    expect(finishedOn(book({ status: "reading" }), "Europe/Paris")).toBeNull();
    expect(finishedOn(book({ status: "read" }), "Europe/Paris")).toBeNull();
    expect(finishedOn(item({ type: "recipe" }), "Europe/Paris")).toBeNull();
  });
});

describe("buildListGroups", () => {
  it("splits the En cours tab into En cours then En pause", () => {
    const reading = book({ status: "reading" });
    const paused = book({ status: "paused" });
    const groups = buildListGroups("book", "reading", [paused, reading], sortDateDesc);
    expect(groups.map((g) => [g.id, g.items])).toEqual([
      ["active", [reading]],
      ["paused", [paused]],
    ]);
    expect(groups.every((g) => g.showHeader)).toBe(true);
  });

  it("keeps a single headerless group when nothing is paused", () => {
    const reading = book({ status: "reading" });
    const groups = buildListGroups("book", "reading", [reading], sortDateDesc);
    expect(groups).toEqual([{ id: "active", items: [reading], showHeader: false }]);
  });

  it("groups series en cours and en pause the same way", () => {
    const watching = series({ status: "in_progress" });
    const paused = series({ status: "paused" });
    expect(
      buildListGroups("movie", "in_progress", [watching, paused], sortDateDesc).map((g) => g.id),
    ).toEqual(["active", "paused"]);
  });

  it("lists Récemment lus by finish date, newest first", () => {
    const october = book(
      { status: "read", title: "Octobre" },
      { fieldsUpdatedAt: { read: "2026-10-10T10:00:00.000Z" } },
    );
    const november = book(
      { status: "read", title: "Novembre" },
      { fieldsUpdatedAt: { read: "2026-11-10T10:00:00.000Z" } },
    );
    const unknown = book({ status: "read", title: "Sans date" });
    const groups = buildListGroups("book", "read", [october, unknown, november], sortDateDesc);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.id).toBe("recentlyDone");
    expect(groups[0]!.showHeader).toBe(true);
    expect(groups[0]!.items.map((i) => i.title)).toEqual(["Novembre", "Octobre", "Sans date"]);
  });

  it("drops the Récemment header when another order is chosen", () => {
    const low = book({ status: "read", rating: 2 });
    const high = book({ status: "read", rating: 5 });
    const groups = buildListGroups("book", "read", [low, high], { field: "rating", order: "desc" });
    expect(groups).toEqual([{ id: "all", items: [high, low], showHeader: false }]);
    const oldest = buildListGroups("book", "read", [low, high], { field: "date", order: "asc" });
    expect(oldest[0]!.showHeader).toBe(false);
  });

  it("puts checked shopping items in Dans le panier", () => {
    const milk = item({ type: "shopping", title: "Lait" });
    const eggs = item({ type: "shopping", title: "Œufs", checked: true });
    const groups = buildListGroups("shopping", null, [eggs, milk], sortDateDesc);
    expect(groups.map((g) => [g.id, g.items.map((i) => i.title), g.showHeader])).toEqual([
      ["toBuy", ["Lait"], false],
      ["cart", ["Œufs"], true],
    ]);
  });

  it("omits an empty cart and returns no group for an empty list", () => {
    const milk = item({ type: "shopping", title: "Lait" });
    expect(buildListGroups("shopping", null, [milk], sortDateDesc).map((g) => g.id)).toEqual([
      "toBuy",
    ]);
    expect(buildListGroups("book", "all", [], sortDateDesc)).toEqual([]);
  });

  it("sorts other tabs with the chosen order", () => {
    const first = book({ title: "A" }, { createdAt: "2026-01-01T00:00:00.000Z" });
    const second = book({ title: "B" }, { createdAt: "2026-02-01T00:00:00.000Z" });
    const [group] = buildListGroups("book", "to_read", [first, second], sortDateDesc);
    expect(group!.items.map((i) => i.title)).toEqual(["B", "A"]);
    const [asc] = buildListGroups("book", "to_read", [second, first], {
      field: "date",
      order: "asc",
    });
    expect(asc!.items.map((i) => i.title)).toEqual(["A", "B"]);
  });
});

describe("rowIndicator", () => {
  it("shows reading progress first", () => {
    const reading = book({
      status: "reading",
      pageCount: 580,
      pagesRead: 212,
      loanedTo: "Alex",
      rating: 4,
    });
    expect(rowIndicator(reading)).toEqual({ kind: "progress", percent: 37 });
  });

  it("caps progress between 0 and 100 and skips books without a page count", () => {
    expect(rowIndicator(book({ status: "paused", pageCount: 100, pagesRead: 100 }))).toEqual({
      kind: "progress",
      percent: 100,
    });
    expect(rowIndicator(book({ status: "reading", pagesRead: 12 }))).toBeNull();
  });

  it("shows the next episode of a series in progress", () => {
    expect(rowIndicator(series({ status: "in_progress", nextEpisodeKey: "S2E4" }))).toEqual({
      kind: "nextEpisode",
      episode: "S2E4",
    });
    expect(rowIndicator(series({ status: "watched", nextEpisodeKey: "S2E4", rating: 3 }))).toEqual({
      kind: "stars",
      value: 3,
    });
  });

  it("shows Prêté before stars", () => {
    expect(rowIndicator(book({ status: "read", loanedTo: "Alex", rating: 5 }))).toEqual({
      kind: "loan",
    });
  });

  it("shows stars only once finished, and always for artists", () => {
    expect(rowIndicator(book({ status: "read", rating: 4 }))).toEqual({ kind: "stars", value: 4 });
    expect(rowIndicator(book({ status: "to_read", rating: 4 }))).toBeNull();
    expect(rowIndicator(item({ type: "music_track", status: "listened", rating: 2 }))).toEqual({
      kind: "stars",
      value: 2,
    });
    expect(rowIndicator(item({ type: "music_artist", rating: 5 }))).toEqual({
      kind: "stars",
      value: 5,
    });
    expect(rowIndicator(item({ type: "recipe" }))).toBeNull();
  });
});

describe("rowMetaParts", () => {
  it("gives a book its author, page and finish month", () => {
    expect(
      rowMetaParts(
        book({ status: "reading", author: "J.-B. Andrea", pagesRead: 212 }),
        "reading",
        "UTC",
      ),
    ).toEqual([
      { kind: "text", value: "J.-B. Andrea" },
      { kind: "page", page: 212 },
    ]);
    expect(
      rowMetaParts(
        book(
          { status: "read", author: "H. Le Tellier" },
          { fieldsUpdatedAt: { read: "2026-11-02T10:00:00.000Z" } },
        ),
        "read",
        "UTC",
      ),
    ).toEqual([
      { kind: "text", value: "H. Le Tellier" },
      { kind: "finished", date: "2026-11-02" },
    ]);
  });

  it("gives a film its director and year, else who recommended it", () => {
    expect(
      rowMetaParts(movie({ director: "Agnès Varda", releaseYear: 1962 }), "all", "UTC"),
    ).toEqual([
      { kind: "text", value: "Agnès Varda" },
      { kind: "year", year: 1962 },
    ]);
    expect(rowMetaParts(series({ releaseYear: 2015 }), "all", "UTC")).toEqual([
      { kind: "series" },
      { kind: "year", year: 2015 },
    ]);
    expect(rowMetaParts(movie({ recommendedBy: "Camille" }), "all", "UTC")).toEqual([
      { kind: "recommendedBy", name: "Camille" },
    ]);
  });

  it("covers tracks, artists, recipes and shopping", () => {
    expect(
      rowMetaParts(item({ type: "music_track", artist: "Mansfield.TYA" }), "all", "UTC"),
    ).toEqual([{ kind: "text", value: "Mansfield.TYA" }]);
    expect(rowMetaParts(item({ type: "music_artist", recommendedBy: "Léa" }), null, "UTC")).toEqual(
      [{ kind: "recommendedBy", name: "Léa" }],
    );
    expect(
      rowMetaParts(
        item({ type: "recipe", ingredients: [{ quantity: "1", name: "œuf" }], notes: "x" }),
        null,
        "UTC",
      ),
    ).toEqual([{ kind: "ingredients", count: 1 }]);
    expect(
      rowMetaParts(item({ type: "recipe", notes: "Pour le goûter\nsuite" }), null, "UTC"),
    ).toEqual([{ kind: "text", value: "Pour le goûter" }]);
    // 025 FR-023: the quantity moved to the row's right; the meta line is the précision only.
    expect(rowMetaParts(item({ type: "shopping", quantity: "200 g" }), null, "UTC")).toEqual([]);
    expect(rowMetaParts(item({ type: "shopping", quantity: "2 kg · bio" }), null, "UTC")).toEqual([
      { kind: "text", value: "bio" },
    ]);
    expect(rowMetaParts(item({ type: "shopping", quantity: "un peu" }), null, "UTC")).toEqual([
      { kind: "text", value: "un peu" },
    ]);
    expect(
      rowMetaParts(
        item({
          type: "shopping",
          quantity: "1,5\u00a0L · demi-écrémé",
          quantityHundredths: 150,
          quantityUnit: "l",
          quantityNote: "demi-écrémé",
        }),
        null,
        "UTC",
      ),
    ).toEqual([{ kind: "text", value: "demi-écrémé" }]);
    expect(rowMetaParts(item({ type: "shopping" }), null, "UTC")).toEqual([]);
  });
});

describe("nextStatus", () => {
  it("advances books À lire → En cours → Lu and resumes paused ones", () => {
    expect(nextStatus(book({ status: "to_read" }))).toBe("reading");
    expect(nextStatus(book({ status: "reading" }))).toBe("read");
    expect(nextStatus(book({ status: "paused" }))).toBe("reading");
    expect(nextStatus(book({ status: "read" }))).toBeNull();
    expect(nextStatus(book({}, { status: null }))).toBe("reading");
  });

  it("advances films to Vu and series through En cours", () => {
    expect(nextStatus(movie({ status: "to_watch" }))).toBe("watched");
    expect(nextStatus(movie({ status: "paused" }))).toBe("watched");
    expect(nextStatus(series({ status: "to_watch" }))).toBe("in_progress");
    expect(nextStatus(series({ status: "in_progress" }))).toBe("watched");
    expect(nextStatus(series({ status: "paused" }))).toBe("in_progress");
    expect(nextStatus(series({ status: "watched" }))).toBeNull();
  });

  it("advances tracks to Écouté and leaves untyped lists alone", () => {
    expect(nextStatus(item({ type: "music_track", status: "to_listen" }))).toBe("listened");
    expect(nextStatus(item({ type: "music_track", status: "listened" }))).toBeNull();
    expect(nextStatus(item({ type: "recipe" }))).toBeNull();
    expect(nextStatus(item({ type: "music_artist" }))).toBeNull();
  });
});

describe("advanceAction", () => {
  it("names the swipe-right action", () => {
    expect(advanceAction(book({ status: "to_read" }))).toEqual({
      kind: "status",
      to: "reading",
      label: "start",
    });
    expect(advanceAction(book({ status: "paused" }))).toEqual({
      kind: "status",
      to: "reading",
      label: "resume",
    });
    expect(advanceAction(book({ status: "reading" }))).toEqual({
      kind: "status",
      to: "read",
      label: "finish",
    });
    expect(advanceAction(movie({ status: "to_watch" }))).toEqual({
      kind: "status",
      to: "watched",
      label: "watched",
    });
    expect(advanceAction(item({ type: "music_track" }))).toEqual({
      kind: "status",
      to: "listened",
      label: "listened",
    });
  });

  it("checks or unchecks shopping items and has nothing for other lists", () => {
    expect(advanceAction(item({ type: "shopping" }))).toEqual({
      kind: "check",
      checked: true,
      label: "check",
    });
    expect(advanceAction(item({ type: "shopping", checked: true }))).toEqual({
      kind: "check",
      checked: false,
      label: "uncheck",
    });
    expect(advanceAction(book({ status: "read" }))).toBeNull();
    expect(advanceAction(item({ type: "recipe" }))).toBeNull();
  });
});

describe("statusOptionsFor", () => {
  it("lists the statuses an item can take, in reading order", () => {
    expect(statusOptionsFor(book())).toEqual(["to_read", "reading", "paused", "read"]);
    expect(statusOptionsFor(movie())).toEqual(["to_watch", "paused", "watched"]);
    expect(statusOptionsFor(series())).toEqual(["to_watch", "in_progress", "paused", "watched"]);
    expect(statusOptionsFor(item({ type: "music_track" }))).toEqual(["to_listen", "listened"]);
    expect(statusOptionsFor(item({ type: "recipe" }))).toEqual([]);
  });
});

describe("statusChangePatch", () => {
  it("clears pages read when a book is finished and restores them on undo", () => {
    const reading = book({ status: "reading", pageCount: 300, pagesRead: 120 });
    expect(statusChangePatch(reading, "read", "2026-12-09")).toEqual({
      patch: { status: "read", pagesRead: null, finishedOn: "2026-12-09" },
      undo: { status: "reading", pagesRead: 120, finishedOn: null },
    });
    expect(statusChangePatch(reading, "paused", "2026-12-09")).toEqual({
      patch: { status: "paused" },
      undo: { status: "reading" },
    });
  });

  it("dates a film watched today (« Aujourd'hui », one tap)", () => {
    expect(statusChangePatch(movie({ status: "to_watch" }), "watched", "2026-12-09")).toEqual({
      patch: { status: "watched", watchedAt: "2026-12-09" },
      undo: { status: "to_watch", watchedAt: null },
    });
    expect(
      statusChangePatch(
        movie({ status: "paused", watchedAt: "2026-01-02" }),
        "watched",
        "2026-12-09",
      ),
    ).toEqual({
      patch: { status: "watched", watchedAt: "2026-12-09" },
      undo: { status: "paused", watchedAt: "2026-01-02" },
    });
  });

  it("clears the finish date when the item leaves Lu / Vu, and undo brings it back", () => {
    const readLongAgo = book({ status: "read", finishedOn: "2019-03-12" });
    expect(statusChangePatch(readLongAgo, "reading", "2026-12-09")).toEqual({
      patch: { status: "reading", finishedOn: null },
      undo: { status: "read", finishedOn: "2019-03-12" },
    });
    const watchedSomeday = movie({ status: "watched", finishDateUnknown: true });
    expect(statusChangePatch(watchedSomeday, "to_watch", "2026-12-09")).toEqual({
      patch: { status: "to_watch", finishDateUnknown: false },
      undo: { status: "watched", finishDateUnknown: true },
    });
  });
});

describe("filters", () => {
  const filters = (patch: Partial<ListFilters>): ListFilters => ({
    ...EMPTY_LIST_FILTERS,
    ...patch,
  });

  it("counts each active choice, sort included", () => {
    expect(activeFilterCount(EMPTY_LIST_FILTERS)).toBe(0);
    expect(
      activeFilterCount(
        filters({
          sort: { field: "rating", order: "desc" },
          mood: "joyeux",
          pace: "lent",
          mediaKind: "series",
          tags: ["a", "b"],
          collection: "Saga",
          loanedOnly: true,
        }),
      ),
    ).toBe(8);
    expect(activeFilterCount(filters({ sort: { field: "date", order: "asc" } }))).toBe(1);
  });

  it("applies mood, pace, tags (any of), series and lending to books", () => {
    const match = book({
      mood: "joyeux",
      pace: "lent",
      tags: ["été", "plage"],
      seriesName: "Dune",
      loanedTo: "Alex",
    });
    const other = book({ mood: "sombre", tags: ["hiver"] });
    const items = [match, other];
    expect(applyListFilters("book", items, filters({ mood: "joyeux" }))).toEqual([match]);
    expect(applyListFilters("book", items, filters({ pace: "lent" }))).toEqual([match]);
    expect(applyListFilters("book", items, filters({ tags: ["plage", "x"] }))).toEqual([match]);
    expect(applyListFilters("book", items, filters({ collection: "Dune" }))).toEqual([match]);
    expect(applyListFilters("book", items, filters({ loanedOnly: true }))).toEqual([match]);
    expect(applyListFilters("book", items, EMPTY_LIST_FILTERS)).toEqual(items);
  });

  it("applies saga and kind to films et séries", () => {
    const saga = movie({ franchiseName: "Star Wars" }, { franchiseId: "sw" });
    const show = series({});
    const items = [saga, show];
    expect(applyListFilters("movie", items, filters({ collection: "Star Wars" }))).toEqual([saga]);
    expect(applyListFilters("movie", items, filters({ mediaKind: "series" }))).toEqual([show]);
  });

  it("ignores filters that do not apply to the list", () => {
    const recipes = [item({ type: "recipe" })];
    expect(
      applyListFilters("recipe", recipes, filters({ mood: "joyeux", loanedOnly: true })),
    ).toEqual(recipes);
  });

  it("offers each list only its own filters", () => {
    const books = [book({ tags: ["été"], seriesName: "Dune" }), book({ tags: ["hiver", "été"] })];
    expect(filterOptionsFor("book", books)).toEqual({
      sortFields: ["date", "rating"],
      discovery: true,
      mediaKind: false,
      tags: ["été", "hiver"],
      collections: ["Dune"],
      loans: true,
      recommenders: [],
    });
    expect(filterOptionsFor("movie", [movie({ franchiseName: "Alien" })])).toMatchObject({
      discovery: true,
      mediaKind: true,
      collections: ["Alien"],
      loans: false,
    });
    expect(filterOptionsFor("shopping", [])).toEqual({
      sortFields: ["date"],
      discovery: false,
      mediaKind: false,
      tags: [],
      collections: [],
      loans: false,
      recommenders: [],
    });
  });
});
