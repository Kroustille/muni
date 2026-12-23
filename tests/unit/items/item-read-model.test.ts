import { describe, expect, it } from "vitest";

import {
  catalogRows,
  clampPagesRead,
  filmMakerLine,
  itemCoverSrc,
  pagesReadPatch,
  pagesStepperApplies,
  quickStatusOptions,
  ratingApplies,
  settingRows,
  shortMonthYear,
  statusChipLabel,
} from "@/components/items/item-read-model";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

const CTX = { todayKey: "2026-12-09", timeZone: "Europe/Paris" };

function make(
  input: Partial<NewItemInput> & Pick<NewItemInput, "type">,
  extra: Partial<Item> = {},
): Item {
  return {
    ...newItem({
      id: "00000000-0000-4000-8000-000000000001",
      title: "L'Anomalie",
      createdAt: "2026-01-01T00:00:00.000Z",
      ...input,
    }),
    ...extra,
  };
}

describe("filmMakerLine", () => {
  it("joins who made it and the year, skipping blanks", () => {
    expect(filmMakerLine({ director: "Justine Triet", releaseYear: 2023 })).toBe(
      "Justine Triet · 2023",
    );
    expect(filmMakerLine({ director: " ", releaseYear: 2023 })).toBe("2023");
    expect(filmMakerLine({ director: null, releaseYear: null })).toBeNull();
  });
});

describe("statusChipLabel", () => {
  it("says when a book was read", () => {
    const read = make(
      { type: "book", status: "read" },
      { fieldsUpdatedAt: { status: "2026-11-12T10:00:00.000Z" } },
    );
    expect(statusChipLabel(read, CTX)).toBe("Lu en nov. 2026");
    expect(statusChipLabel(make({ type: "book", status: "read" }), CTX)).toBe("Lu");
  });

  it("says the day a book was finished, or that it is unknown", () => {
    expect(
      statusChipLabel(make({ type: "book", status: "read", finishedOn: "2019-03-12" }), CTX),
    ).toBe("Lu le 12 mars 2019");
    expect(
      statusChipLabel(make({ type: "book", status: "read", finishDateUnknown: true }), CTX),
    ).toBe("Lu, date inconnue");
    expect(
      statusChipLabel(make({ type: "movie", status: "watched", finishDateUnknown: true }), CTX),
    ).toBe("Vu, date inconnue");
  });

  it("shows the page while reading and the next episode of a series", () => {
    expect(statusChipLabel(make({ type: "book", status: "reading", pagesRead: 212 }), CTX)).toBe(
      "En cours · p. 212",
    );
    expect(statusChipLabel(make({ type: "book", status: "to_read" }), CTX)).toBe("À lire");
    const series = make({
      type: "movie",
      mediaKind: "series",
      status: "in_progress",
      nextEpisodeKey: "S2E3",
    });
    expect(statusChipLabel(series, CTX)).toBe("En cours · S2E3");
  });

  it("uses the watch date of a film", () => {
    expect(
      statusChipLabel(make({ type: "movie", status: "watched", watchedAt: "2026-03-15" }), CTX),
    ).toBe("Vu le 15 mars");
  });

  it("covers shopping, recipes and tracks", () => {
    expect(statusChipLabel(make({ type: "shopping" }), CTX)).toBe("À acheter");
    expect(statusChipLabel(make({ type: "shopping" }, { checked: true }), CTX)).toBe(
      "Dans le panier",
    );
    expect(statusChipLabel(make({ type: "recipe" }), CTX)).toBeNull();
    expect(
      statusChipLabel(make({ type: "recipe" }, { cookedDates: ["2026-11-02", "2026-12-01"] }), CTX),
    ).toBe("Cuisinée le 1er déc.");
    expect(
      statusChipLabel(make({ type: "music_track", status: "listened", artist: "Daft Punk" }), CTX),
    ).toBe("Écouté");
    expect(statusChipLabel(make({ type: "music_artist" }), CTX)).toBeNull();
  });
});

describe("shortMonthYear", () => {
  it("formats a calendar day as an abbreviated month", () => {
    expect(shortMonthYear("2026-11-08")).toBe("nov. 2026");
    expect(shortMonthYear("2026-05-01")).toBe("mai 2026");
    expect(shortMonthYear("bad")).toBe("bad");
  });
});

describe("quick status", () => {
  it("offers the statuses of the type", () => {
    expect(quickStatusOptions(make({ type: "book" })).map((o) => o.label)).toEqual([
      "À lire",
      "En cours",
      "Lu",
      "En pause",
    ]);
    expect(
      quickStatusOptions(make({ type: "movie", mediaKind: "film" })).map((o) => o.value),
    ).toEqual(["to_watch", "paused", "watched"]);
    expect(quickStatusOptions(make({ type: "recipe" }))).toEqual([]);
  });

  it("knows when stars and the pages stepper apply", () => {
    expect(ratingApplies(make({ type: "book", status: "read" }))).toBe(true);
    expect(ratingApplies(make({ type: "book", status: "reading" }))).toBe(false);
    expect(ratingApplies(make({ type: "music_artist" }))).toBe(true);
    expect(ratingApplies(make({ type: "recipe" }))).toBe(false);
    expect(pagesStepperApplies(make({ type: "book", status: "paused" }))).toBe(true);
    expect(pagesStepperApplies(make({ type: "book", status: "read" }))).toBe(false);
    expect(clampPagesRead(-3, 100)).toBe(0);
    expect(clampPagesRead(120, 100)).toBe(100);
    expect(clampPagesRead(42.4, null)).toBe(42);
  });
});

describe("pagesReadPatch (026 FR-003)", () => {
  const book = (pagesRead: number | null) => ({ pagesRead, pageCount: 640 });

  it("saves a new page, up or down, within the book", () => {
    expect(pagesReadPatch(book(null), 1)).toEqual({ pagesRead: 1 });
    expect(pagesReadPatch(book(212), 200)).toEqual({ pagesRead: 200 });
    expect(pagesReadPatch(book(1), 0)).toEqual({ pagesRead: 0 });
    expect(pagesReadPatch(book(212), 999)).toEqual({ pagesRead: 640 });
  });

  it("saves nothing when the page stays, leaving the empty field included", () => {
    expect(pagesReadPatch(book(212), 212)).toBeNull();
    expect(pagesReadPatch(book(640), 999)).toBeNull();
    for (const stored of [null, 0]) {
      expect(pagesReadPatch(book(stored), null)).toBeNull();
      expect(pagesReadPatch(book(stored), 0)).toBeNull();
    }
  });

  it("clears the page of an emptied field, which is no reading", () => {
    expect(pagesReadPatch(book(212), null)).toEqual({ pagesRead: null });
  });
});

describe("catalogRows and settingRows (028 FR-041)", () => {
  const keys = (rows: { key: string }[]) => rows.map((r) => r.key);
  const mine = { mood: "intense", pace: "rapide", recommendedBy: "Camille" } as const;
  const settings = { tags: ["prix"], ...mine };

  it("keeps the catalog's facts of a book apart from the owner's settings", () => {
    const book = make({
      type: "book",
      publisher: "Gallimard",
      pageCount: 336,
      isbn: "9782072895098",
      genres: ["Roman"],
      seriesName: "Cycle",
      seriesPosition: 2,
      loanedTo: "Alex",
      loanedAt: "2026-03-10",
      ...settings,
    });
    expect(keys(catalogRows(book))).toEqual(["publisher", "pageCount", "isbn", "genres"]);
    expect(settingRows(book, CTX).map((r) => [r.key, r.value])).toEqual([
      ["tags", "prix"],
      ["series", "Cycle · tome 2"],
      ["mood", "Intense"],
      ["pace", "Rapide"],
      ["loan", "Alex, depuis le 10 mars"],
    ]);
  });

  it("does the same for a film, whose recommender is no setting", () => {
    const film = make({
      type: "movie",
      mediaKind: "film",
      cast: ["Sandra Hüller"],
      franchiseName: "Ma saga",
      catalogRating: 7.7,
      imdbId: "tt17009710",
      ...settings,
    });
    expect(keys(catalogRows(film))).toEqual(["mediaKind", "cast", "catalogRating", "imdb"]);
    expect(keys(settingRows(film, CTX))).toEqual(["tags", "saga", "mood", "pace"]);
  });

  it("has nothing for a bare book, and an ouvrage for a recipe", () => {
    expect(catalogRows(make({ type: "book" }))).toEqual([]);
    expect(settingRows(make({ type: "book" }), CTX)).toEqual([]);
    const recipe = make({ type: "recipe", cookbookId: "00000000-0000-4000-8000-0000000000cb" });
    expect(catalogRows(recipe)).toEqual([]);
    expect(settingRows(recipe, CTX, { cookbookTitle: "Grand Livre" })).toHaveLength(1);
  });
});

describe("misc", () => {
  it("asks the covers route for a size m cover only when the item has a catalog id", () => {
    expect(itemCoverSrc(make({ type: "book" }))).toBeNull();
    expect(itemCoverSrc(make({ type: "recipe" }))).toBeNull();
    const src = itemCoverSrc(make({ type: "book" }, { isbn: "9782072895098" }));
    expect(src).toMatch(/^\/api\/covers\/book\?/);
    expect(src).toContain("size=m");
  });
});
