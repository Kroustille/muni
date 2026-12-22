import { describe, expect, it } from "vitest";

import {
  evidenceUpTo,
  pageEvidence,
  stampDay,
  statusEvidence,
} from "@/application/reading-days/reading-evidence";
import { keepDay } from "@/application/reading-days/reading-day-changes";
import { datedFinishDay } from "@/application/shared/finish-day";
import { parseHlc } from "@/domain/clock";
import { BOOK_STATUSES, newItem, type Item } from "@/domain/item";
import {
  AFTER_MIDNIGHT,
  BEFORE_MIDNIGHT,
  CREATED,
  DATE_ONLY_STAMP,
  DAY_AFTER_MIDNIGHT,
  DAY_BEFORE_MIDNIGHT,
  DEVICE_ONE,
  DEVICE_TWO,
  ISO_STAMP,
  PARIS,
  bookCases,
  buildBook,
  legacyReadingActivityDays,
  seededRandom,
  stampAt,
} from "./fixtures";

const cases = bookCases();
const STATUS = stampAt("2026-05-01T08:00:00.000Z");
const PAGE = stampAt("2026-05-10T20:00:00.000Z", DEVICE_TWO);

/** [readOn, stamp, insightsOnly] of the status evidence. */
const told = (book: Item) =>
  statusEvidence(book).map(({ readOn, stamp, insightsOnly }) => [readOn, stamp, insightsOnly]);

describe("stampDay", () => {
  it("is the Paris day, on both sides of midnight and in summer time", () => {
    expect(stampDay(stampAt(BEFORE_MIDNIGHT))).toBe(DAY_BEFORE_MIDNIGHT);
    expect(stampDay(stampAt(AFTER_MIDNIGHT))).toBe(DAY_AFTER_MIDNIGHT);
    expect(stampDay(stampAt("2026-07-01T21:59:59.999Z"))).toBe("2026-07-01");
    expect(stampDay(stampAt("2026-07-01T22:00:00.000Z"))).toBe("2026-07-02");
    expect(stampDay(stampAt(AFTER_MIDNIGHT), "UTC")).toBe("2026-12-16");
  });

  it("is null for a malformed stamp", () => {
    expect(stampDay("nonsense")).toBeNull();
  });
});

describe("pageEvidence", () => {
  it("tells the day of the last page change, with its page and its own stamp", () => {
    expect(pageEvidence(cases.readingWithPage!)).toEqual({
      bookId: cases.readingWithPage!.id,
      readOn: "2026-05-10",
      stamp: PAGE,
      page: 212,
      insightsOnly: false,
    });
  });

  it("is told on the finish day too, whose line shows that page", () => {
    const book = buildBook({
      status: "read",
      finishedOn: "2026-05-10",
      pagesRead: 300,
      fieldsUpdatedAt: { pagesRead: PAGE },
    });
    expect(pageEvidence(book)).toMatchObject({ readOn: "2026-05-10", page: 300 });
  });

  it("tells nothing without a page, without a stamp or for another item type", () => {
    expect(pageEvidence(cases.clearedPage!)).toBeNull();
    expect(pageEvidence(cases.zeroPage!)).toBeNull();
    expect(pageEvidence(buildBook({ pagesRead: 12 }))).toBeNull();
    expect(
      pageEvidence(buildBook({ pagesRead: 12, fieldsUpdatedAt: { pagesRead: "nonsense" } })),
    ).toBeNull();
    const movie = newItem({ id: DEVICE_ONE, type: "movie", title: "Film", createdAt: CREATED });
    expect(
      pageEvidence({ ...movie, pagesRead: 3, fieldsUpdatedAt: { pagesRead: PAGE } }),
    ).toBeNull();
    expect(statusEvidence({ ...movie, fieldsUpdatedAt: { status: STATUS } })).toEqual([]);
  });

  it("holds for a deleted book, whose days come back with it", () => {
    expect(pageEvidence(cases.deleted!)).toMatchObject({ page: 12 });
    expect(statusEvidence(cases.deleted!)).toHaveLength(1);
  });
});

describe("statusEvidence", () => {
  it.each<[string, unknown[]]>([
    ["reading", [["2026-05-01", STATUS, false]]],
    ["toRead", [["2026-05-01", STATUS, true]]],
    ["paused", [["2026-05-01", STATUS, true]]],
    [
      "clearedPage",
      [
        ["2026-05-01", STATUS, true],
        ["2026-05-10", PAGE, true],
      ],
    ],
    [
      "zeroPage",
      [
        ["2026-05-01", STATUS, false],
        ["2026-05-10", PAGE, true],
      ],
    ],
    ["readingWithPage", [["2026-05-01", STATUS, false]]],
    // « Lu », never dated by its answer: the status day counted beside the first « Lu » (finish).
    ["finishedUnrecorded", [["2026-05-01", STATUS, true]]],
    // « Terminé quand ? » answered: only the cleared page still tells something.
    ["finishedKnownDay", [["2026-05-10", PAGE, true]]],
    ["finishedUnknownDay", [["2026-05-10", PAGE, true]]],
    [
      "readAgain",
      [
        ["2026-05-01", STATUS, false],
        ["2026-02-01", stampAt("2026-02-01T08:00:00.000Z"), true],
      ],
    ],
    ["untouched", []],
  ])("%s", (name, expected) => {
    expect(told(cases[name]!)).toEqual(expected);
    expect(statusEvidence(cases[name]!).every(({ page }) => page === null)).toBe(true);
  });

  it("leaves the finish day out: it is derived", () => {
    const marked = buildBook({
      status: "read",
      finishedOn: "2026-05-01",
      fieldsUpdatedAt: { status: STATUS, read: STATUS, pagesRead: STATUS },
    });
    expect(statusEvidence(marked)).toEqual([]);
    expect(statusEvidence({ ...marked, finishedOn: null })).toEqual([]);
  });

  it("tells one gesture once, « En cours » winning over the page it clears", () => {
    const fieldsUpdatedAt = { status: STATUS, pagesRead: STATUS };
    expect(told(buildBook({ status: "paused", fieldsUpdatedAt }))).toHaveLength(1);
    expect(told(buildBook({ status: "reading", fieldsUpdatedAt }))).toEqual([
      ["2026-05-01", STATUS, false],
    ]);
  });
});

describe("stamps that are not HLCs", () => {
  it("become one, the same on every device, on the same day and instant", async () => {
    const page = pageEvidence(cases.isoStamps!)!;
    const [status] = statusEvidence(cases.isoStamps!);
    expect(page).toMatchObject({ readOn: "2026-03-15", page: 30 });
    expect(parseHlc(page.stamp).wallMs).toBe(Date.parse(ISO_STAMP));
    expect(status).toMatchObject({ readOn: "2026-04-02", insightsOnly: false });
    expect(parseHlc(status!.stamp).wallMs).toBe(Date.parse(`${DATE_ONLY_STAMP}T00:00:00.000Z`));
    expect(stampDay(status!.stamp)).toBe(status!.readOn);
    expect(pageEvidence(cases.isoStamps!)).toEqual(page);
    expect((await keepDay(page)).apply(undefined)?.createdAt).toBe(ISO_STAMP);
  });
});

describe("evidenceUpTo", () => {
  const start = "2026-05-01T08:00:00.000Z";

  it("cuts the status evidence after the start, to the millisecond", () => {
    const book = (at: string) =>
      statusEvidence(buildBook({ status: "reading", fieldsUpdatedAt: { status: stampAt(at) } }));
    expect(evidenceUpTo(book(start), start)).toHaveLength(1);
    expect(evidenceUpTo(book("2026-05-01T08:00:00.001Z"), start)).toEqual([]);
    expect(evidenceUpTo(book("2026-04-30T08:00:00.000Z"), start)).toHaveLength(1);
  });

  it("never cuts the page evidence (FR-022)", () => {
    const page = pageEvidence(cases.readingWithPage!)!;
    expect(evidenceUpTo([page, ...statusEvidence(cases.clearedPage!)], start)).toEqual([
      page,
      statusEvidence(cases.clearedPage!)[0],
    ]);
  });
});

describe("SC-004: evidence and finish days are the days of the old rule", () => {
  const daysOf = (book: Item): Set<string> => {
    const page = pageEvidence(book, PARIS);
    const finish = datedFinishDay(book, PARIS);
    return new Set([
      ...(page === null ? [] : [page.readOn]),
      ...statusEvidence(book, PARIS).map(({ readOn }) => readOn),
      ...(finish === null ? [] : [finish]),
    ]);
  };

  it("for every fixture", () => {
    for (const [name, book] of Object.entries(cases)) {
      if (book.deletedAt !== null) continue;
      expect(daysOf(book), name).toEqual(legacyReadingActivityDays([book], PARIS));
    }
  });

  it("for any book", () => {
    const random = seededRandom(4);
    const stamp = (): string | undefined => {
      // Two days of hours around a midnight, so that stamps share days and straddle it.
      const iso = new Date(
        Date.parse("2026-12-15T12:00:00.000Z") + random.int(48) * 3_600_000,
      ).toISOString();
      return random.pick([
        undefined,
        stampAt(iso, DEVICE_ONE),
        stampAt(iso, DEVICE_TWO, 3),
        iso,
        iso.slice(0, 10),
        "nonsense",
      ]);
    };
    let compared = 0;
    for (let round = 0; round < 5000; round++) {
      const stamps = Object.entries({ status: stamp(), pagesRead: stamp(), read: stamp() });
      const book = buildBook({
        status: random.pick([null, ...BOOK_STATUSES]),
        pagesRead: random.pick([null, 0, 12]),
        finishedOn: random.pick([null, null, "2026-12-16", "2026-11-02"]),
        finishDateUnknown: random.pick([false, false, true]),
        fieldsUpdatedAt: Object.fromEntries(
          stamps.filter((entry): entry is [string, string] => entry[1] !== undefined),
        ),
      });
      const expected = legacyReadingActivityDays([book], PARIS);
      expect(daysOf(book), JSON.stringify(book)).toEqual(expected);
      compared += expected.size;
    }
    expect(compared).toBeGreaterThan(5000);
  });
});
