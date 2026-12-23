import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WorkReadView } from "@/components/items/work-read-view";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

const page = vi.hoisted(() => ({
  openField: null as string | null,
  reminder: { enabled: false, airDate: null as string | null },
  hasEditions: null as boolean | null,
}));

const person = (n: number) => `00000000-0000-4000-8000-00000000010${n}`;
const CAMILLE = person(1);
const LEA = person(2);
const NAMES: Record<string, string> = { [CAMILLE]: "Camille", [LEA]: "Léa" };

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({ keep() {}, flush() {}, forget() {}, leftovers: async () => [] }),
  getEditHint: () => ({}),
  getItemUseCases: async () => ({}),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  DirectEditScope: ({ children }: { children: ReactNode }) => children,
  useDirectEdit: () => ({
    owner: { kind: "item", id: "00000000-0000-4000-8000-000000000001" },
    openField: page.openField,
    open() {},
    shut() {},
    save: async () => true,
    apply: async () => null,
    show() {},
  }),
  useFieldTools: () => ({ resumed: undefined, applyEdit: async () => null, tell() {} }),
}));
vi.mock("@/components/people-places/use-person-names", () => ({
  usePersonNames: () => (id: string) => NAMES[id],
}));
vi.mock("@/components/reading-days/use-book-reading-days", () => ({
  useBookReadingDays: ({ type }: { type: string }) => ({
    today: { recorded: false, todayPage: null, canRemove: false, loaded: true },
    section: type === "book" ? {} : null,
  }),
}));
vi.mock("@/components/reading-days/use-read-today", () => ({
  useReadToday: () => ({ pressed: false, onPress() {}, sheet: null }),
}));

/** The parts of other files: where they are is what matters here. */
const part = vi.hoisted(() => (name: string) => () => `[${name}]`);
vi.mock("@/components/reading-days/reading-days-section", () => ({
  ReadingDaysSection: part("days"),
}));
vi.mock("@/components/items/item-quotes", () => ({ ItemQuotes: part("quotes") }));
vi.mock("@/components/links/linked-section", () => ({ LinkedSection: part("linked") }));
vi.mock("@/components/books/book-editions-section", () => ({
  BookEditionsSection: part("editions"),
  useHasEditions: () => page.hasEditions,
}));
vi.mock("@/components/movies/movie-streaming-section", () => ({
  MovieStreamingSection: part("streaming"),
}));
vi.mock("@/components/items/recommender-sheet", () => ({ RecommenderSheet: () => null }));
vi.mock("@/components/items/loan-sheet", () => ({ LoanSheet: () => null }));
vi.mock("@/components/movies/release-reminder-sheet", () => ({
  ReleaseReminderSheet: () => null,
  useReleaseReminder: () => page.reminder,
  isReminderSet: ({ enabled, airDate }: { enabled: boolean; airDate: string | null }) =>
    enabled && airDate !== null,
}));

/** 028 T2849: a book's, a film's and a series' page, in the order of FR-041. */

const work = (input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item =>
  newItem({
    id: "00000000-0000-4000-8000-000000000001",
    title: "L'Anomalie",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...input,
  });

const FULL_BOOK = work({
  type: "book",
  author: "Hervé Le Tellier",
  status: "read",
  finishedOn: "2026-12-20",
  rating: 4,
  notes: "Lu d'une traite.",
  tags: ["roman", "avion"],
  seriesName: "Les Vols",
  seriesPosition: 1,
  mood: "intense",
  pace: "rapide",
  recommendedByPersonId: CAMILLE,
  loanedToPersonId: LEA,
  loanedAt: "2025-11-08",
  notOwned: true,
  publicationYear: 2020,
  publisher: "Gallimard",
  pageCount: 327,
  isbn: "9782072895098",
  genres: ["Roman"],
  synopsis: "Un avion se pose deux fois.",
});
const FULL_SERIES = work({
  type: "movie",
  title: "Dark",
  mediaKind: "series",
  status: "in_progress",
  notes: "À revoir.",
  tags: ["temps"],
  franchiseName: "Winden",
  franchiseOrder: 2,
  mood: "sombre",
  pace: "lent",
  recommendedByPersonId: CAMILLE,
  director: "Baran bo Odar",
  releaseYear: 2017,
  cast: ["Louis Hofmann"],
  imdbId: "tt5753856",
  synopsis: "Un enfant disparaît.",
});

function render(item: Item, headingLevel?: 1 | 2): string {
  return renderToStaticMarkup(
    createElement(WorkReadView, {
      item,
      tagSuggestions: [],
      headingLevel,
      onReload() {},
      onDelete() {},
    }) as ReactElement,
  );
}

const all = (html: string, pattern: RegExp): string[] =>
  [...html.matchAll(pattern)].map((match) => match[1]!);
/** Every field of the page, in its order; « Rangement » also names its lines. */
const fields = (html: string) => all(html, /data-field="([^"]+)" data-pattern/gu);
const lines = (html: string) => all(html, /data-testid="edit-setting" data-field="([^"]+)"/gu);
const adds = (html: string) => all(html, /data-add="([^"]+)"/gu);
const addLabels = (html: string) => all(html, /data-add="[^"]+">.*?<\/svg>([^<]+)</gu);
/** Shows these in this order. */
function expectInOrder(html: string, marks: readonly string[]): void {
  const places = marks.map((mark) => [mark, html.indexOf(mark)] as const);
  for (const [mark, at] of places) expect(at, mark).toBeGreaterThan(-1);
  expect(places.map(([mark]) => mark)).toEqual(
    [...places].sort((a, b) => a[1] - b[1]).map(([mark]) => mark),
  );
}

beforeEach(() => {
  page.openField = null;
  page.reminder = { enabled: false, airDate: null };
  page.hasEditions = null;
});

describe("the order of the page (FR-041)", () => {
  it("goes from the header to « Supprimer » on a book", () => {
    expectInOrder(render(FULL_BOOK), [
      'data-field="title"',
      'data-field="author"',
      "· 2020",
      "Conseillé par Camille",
      'data-field="finishedOn"',
      'data-testid="detail-status-chip"',
      'data-testid="detail-not-owned"',
      'data-field="stars"',
      'data-field="status"',
      'data-field="notOwned"',
      "Tes impressions",
      "Rangement",
      "[quotes]",
      "[days]",
      "[editions]",
      "[linked]",
      "Résumé",
      "Informations",
      'data-testid="detail-delete"',
    ]);
  });

  it("goes from the header to « Supprimer » on a series", () => {
    page.reminder = { enabled: true, airDate: "2026-12-30" };
    const html = render(FULL_SERIES);
    expectInOrder(html, [
      'data-field="title"',
      "Baran bo Odar · 2017",
      "Conseillé par Camille",
      'data-field="status"',
      "Tes impressions",
      "Rangement",
      "[quotes]",
      "Épisodes",
      "[linked]",
      "Résumé",
      "Informations",
    ]);
    for (const absent of ["[days]", "[editions]", 'data-field="stars"', "Terminé quand"]) {
      expect(html).not.toContain(absent);
    }
  });

  it("puts « + » between the settings and the lists", () => {
    expectInOrder(render({ ...FULL_BOOK, pace: null }), [
      "Rangement",
      'data-testid="edit-add-line"',
      "[quotes]",
    ]);
  });

  it("has its title as h1, or h2 in the split panel", () => {
    expect(render(FULL_BOOK)).toMatch(/<h1[^>]*>L&#x27;Anomalie<\/h1>/u);
    expect(render(FULL_BOOK, 2)).toMatch(/<h2[^>]*>L&#x27;Anomalie<\/h2>/u);
  });

  it("shows the page reached of a book being read, and no stars yet", () => {
    const html = render({ ...FULL_BOOK, status: "reading", finishedOn: null, pagesRead: 212 });
    expectInOrder(html, ['data-field="status"', 'data-field="page"', 'data-testid="read-today"']);
    expect(html).toContain("p. 212 sur 327");
    expect(html).not.toContain('data-field="stars"');
  });

  it("offers « J'ai lu aujourd'hui » until the book is read; its days are always listed", () => {
    for (const status of ["to_read", "reading", "paused", "read"] as const) {
      const html = render(work({ type: "book", status }));
      expect(html.includes('data-testid="read-today"'), status).toBe(status !== "read");
      expect(html, status).toContain("[days]");
    }
  });
});

describe("the header", () => {
  it("lets the author be touched, not the year nor who made a film", () => {
    expect(render(FULL_BOOK)).toMatch(/data-testid="edit-read">Hervé Le Tellier</u);
    expect(render(FULL_SERIES)).not.toContain('data-field="author"');
  });

  it("keeps the year alone when there is no author", () => {
    const html = render({ ...FULL_BOOK, author: null });
    expect(html).toContain(">2020<");
    expect(html).not.toContain("· 2020");
  });

  it("says who recommended a film too, under its title", () => {
    const film = work({ type: "movie", mediaKind: "film", recommendedBy: "Tom" });
    expect(render(film)).toMatch(/data-field="recommendedBy" data-pattern="person".*Tom/u);
  });
});

describe("the finish day, in the header", () => {
  const chip = /data-field="finishedOn" data-pattern="date".*?data-testid="detail-status-chip"/u;
  const film = work({ type: "movie", mediaKind: "film", status: "watched" });

  it("is touched on its chip once finished, whatever is known of the day", () => {
    for (const finish of [
      { finishedOn: "2026-12-20" },
      { finishedOn: null, finishDateUnknown: true },
      { finishedOn: null },
    ])
      expect(render({ ...FULL_BOOK, ...finish })).toMatch(chip);
    expect(render(film)).toMatch(chip);
  });

  it("says what the chip says on its button", () => {
    expect(render({ ...FULL_BOOK, finishedOn: "2019-03-12" })).toContain(
      'aria-label="Modifier la date de fin de lecture : Lu le 12 mars 2019"',
    );
    expect(render({ ...film, finishDateUnknown: true })).toContain(
      'aria-label="Modifier la date de visionnage : Vu, date inconnue"',
    );
  });

  it("is a plain chip before that", () => {
    const reading: Item = { ...FULL_BOOK, status: "reading", finishedOn: null, pagesRead: 212 };
    expect(render(reading)).toContain("En cours · p. 212");
    expect(render(reading)).not.toContain('data-field="finishedOn"');
    expect(render(FULL_SERIES)).not.toContain('data-field="finishedOn"');
  });

  it("isn't asked again on a work opened finished", () => {
    for (const item of [FULL_BOOK, film])
      expect(render(item)).not.toContain('data-testid="finish-date"');
  });
});

describe("« Rangement »", () => {
  it("has every setting of a book, in order, each with its value", () => {
    const html = render(FULL_BOOK);
    expect(lines(html)).toEqual(["tags", "series", "mood", "pace", "loan"]);
    for (const value of ["roman", "avion", "Les Vols · tome 1", "Intense", "Rapide"]) {
      expect(html).toContain(value);
    }
    expect(html).toMatch(/Prêté à<.*Léa, depuis le 8 nov\. 2025/u);
  });

  it("has a saga and a reminder on a series", () => {
    page.reminder = { enabled: true, airDate: "2025-12-30" };
    const html = render(FULL_SERIES);
    expect(lines(html)).toEqual(["tags", "saga", "mood", "pace", "reminder"]);
    expect(html).toContain("Winden · n° 2");
    expect(html).toContain("30 déc. 2025");
  });

  it("has the one line that is filled", () => {
    expect(lines(render(work({ type: "book", pace: "lent" })))).toEqual(["pace"]);
  });

  it("is gone without a setting", () => {
    expect(render(work({ type: "book" }))).not.toContain("Rangement");
  });

  it("shows the line being opened from « + »", () => {
    page.openField = "series";
    const html = render(work({ type: "book" }));
    expect(lines(html)).toEqual(["series"]);
    expect(html).toContain('aria-label="Tome"');
  });
});

describe("the « + » line (FR-040)", () => {
  const FILLED: Record<string, Partial<Item>> = {
    notes: { notes: "Oui" },
    recommendedBy: { recommendedBy: "Tom" },
    tags: { tags: ["a"] },
    loan: { loanedTo: "Tom" },
    saga: { franchiseName: "Dune" },
    author: { author: "Moi" },
    mood: { mood: "intense" },
    pace: { pace: "lent" },
    series: { seriesName: "Dune" },
    notOwned: { notOwned: true },
  };
  const fill = (item: Item, names: readonly string[]): Item =>
    names.reduce((filled, name) => ({ ...filled, ...FILLED[name] }) as Item, item);
  /** The line shows four and folds the rest: filling the first ones shows the next. */
  const unfolded = (item: Item) => {
    const shown = new Set<string>();
    let left = item;
    for (;;) {
      const next = adds(render(left)).filter((field) => !shown.has(field));
      if (next.length === 0) return [...shown];
      next.forEach((field) => shown.add(field));
      left = fill(left, next);
    }
  };

  it("offers four fields of a bare book, then « Autres… »", () => {
    const html = render(work({ type: "book" }));
    expect(addLabels(html)).toEqual(["Impressions", "Conseillé par", "Tag", "Prêté à"]);
    expect(html).toContain("Autres…");
  });

  it("keeps the order of the table for a book", () => {
    expect(unfolded(work({ type: "book", author: "Moi" }))).toEqual([
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "mood",
      "pace",
      "series",
      "notOwned",
    ]);
  });

  it("offers the author of a book that has none, behind « Autres… »", () => {
    expect(unfolded(work({ type: "book" }))).toEqual([
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "author",
      "mood",
      "pace",
      "series",
      "notOwned",
    ]);
  });

  it("keeps the order of the table for a film", () => {
    const film = work({ type: "movie", mediaKind: "film" });
    expect(addLabels(render(film))).toEqual(["Impressions", "Conseillé par", "Tag", "Saga"]);
    expect(unfolded(film)).toEqual(["notes", "recommendedBy", "tags", "saga", "mood", "pace"]);
  });

  it("adds the reminder for a series", () => {
    expect(unfolded(work({ type: "movie", mediaKind: "series" })).at(-1)).toBe("reminder");
  });

  it("offers another edition only when the library has none", () => {
    const book: Item = { ...FULL_BOOK, pace: null };
    page.hasEditions = false;
    expect(adds(render(book))).toEqual(["pace", "edition"]);
    page.hasEditions = true;
    expect(adds(render(book))).toEqual(["pace"]);
  });

  it("is gone when nothing is missing", () => {
    page.reminder = { enabled: true, airDate: "2025-12-30" };
    expect(render(FULL_SERIES)).not.toContain("edit-add-line");
  });

  it("doesn't offer who isn't read from the device yet", () => {
    const book = work({
      type: "book",
      recommendedByPersonId: person(8),
      loanedToPersonId: person(9),
    });
    expect(adds(render(book))).not.toContain("recommendedBy");
    expect(adds(render(book))).not.toContain("loan");
  });
});

describe("« Informations »", () => {
  const information = (html: string) => html.slice(html.indexOf("Informations"));

  it("holds what the catalog says, and nothing reacts in it", () => {
    const html = information(render(FULL_BOOK));
    expect(all(html, /<dt[^>]*>([^<]+)</gu)).toEqual([
      "Éditeur",
      "Nombre de pages",
      "ISBN",
      "Genres",
    ]);
    expect(html).not.toContain("data-field");
    expect(html).not.toContain("Léa");
  });

  it("has a film's facts and where to watch it", () => {
    const html = information(render(FULL_SERIES));
    expect(all(html, /<dt[^>]*>([^<]+)</gu)).toEqual(["Type", "Distribution", "IMDb"]);
    expect(html).toContain("[streaming]");
  });
});

describe("one place for each field (SC-003)", () => {
  const cases: [string, Item][] = [
    ["a full book", FULL_BOOK],
    ["a bare book", work({ type: "book" })],
    ["a book being read", work({ type: "book", status: "reading", pageCount: 300 })],
    ["a full series", FULL_SERIES],
    ["a bare film", work({ type: "movie", mediaKind: "film" })],
  ];
  it.each(cases)("names each once on %s", (_, item) => {
    const names = [...fields(render(item)), ...adds(render(item))];
    expect(names).toEqual([...new Set(names)]);
  });

  it("has all of them on a full book", () => {
    expect(fields(render(FULL_BOOK)).sort()).toEqual(
      [
        "title",
        "author",
        "recommendedBy",
        "stars",
        "status",
        "finishedOn",
        "notOwned",
        "notes",
        "tags",
        "series",
        "mood",
        "pace",
        "loan",
      ].sort(),
    );
  });
});
