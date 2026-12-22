import { beforeAll, describe, expect, it } from "vitest";

import { createLifeLedger, type LifeLedger } from "@/application/memories-growth/life-ledger";
import { buildLifeThread, type LifeThread } from "@/application/memories-growth/life-thread";
import {
  groupTimelineDays,
  monthKey,
  type TimelineEntry,
} from "@/application/memories-growth/timeline";
import {
  ALL_TIMELINE_FILTER,
  onlyChip,
  type TimelineChip,
} from "@/application/memories-growth/timeline-filter";
import { periodHolding, resolvePeriodBounds } from "@/application/recap/period";
import type { RecapPeriodGranularity } from "@/domain/recap";
import { createLife, fiveYears, type Life } from "./life-fixtures";

/** 027 T2723 (FR-020, FR-022): the thread starts at the period and goes on into the past. */

const TODAY = "2026-12-22";

const souvenir = (day: string, title = day): TimelineEntry => ({
  kind: "souvenir",
  occurredOn: day,
  souvenirId: title,
  title,
  favourite: false,
  mood: null,
  body: null,
  place: null,
  links: [],
  createdAt: `${day}T10:00:00.000Z`,
});
const film = (day: string): TimelineEntry => ({
  kind: "domain",
  occurredOn: day,
  sortInstant: `${day}T12:00:00.000Z`,
  achievement: {
    domainId: "movie",
    occurredOn: day,
    sortInstant: `${day}T12:00:00.000Z`,
    title: "Perfect Days",
  },
  item: null,
});
const achievement = (day: string): TimelineEntry => ({
  kind: "achievement",
  occurredOn: day,
  achievementId: day,
  title: "Semi-marathon",
});
const goal = (day: string): TimelineEntry => ({
  kind: "goal_completed",
  occurredOn: day,
  goalId: day,
  title: "Un film par semaine",
});

function ledgerOf(entries: readonly (TimelineEntry | string)[]): LifeLedger {
  return {
    today: TODAY,
    days: groupTimelineDays(entries.map((e) => (typeof e === "string" ? souvenir(e) : e))),
    counts: new Map(),
    domainEvents: [],
    freeIdeas: [],
    souvenirs: [],
    achievements: [],
    goals: [],
    compositionSessions: [],
    compositions: [],
    readingDays: [],
    complete: true,
  };
}

type Asked = { chip?: TimelineChip; monthCount?: number };

function threadOf(
  entries: readonly (TimelineEntry | string)[],
  granularity: RecapPeriodGranularity,
  day: string,
  { chip, monthCount = 1 }: Asked = {},
): LifeThread {
  return buildLifeThread(ledgerOf(entries), {
    period: resolvePeriodBounds(periodHolding(day, granularity)),
    filter: chip ? onlyChip(ALL_TIMELINE_FILTER, chip) : ALL_TIMELINE_FILTER,
    monthCount,
  });
}

const months = (thread: LifeThread) => thread.months.map(monthKey);
const days = (thread: LifeThread) => thread.months.flatMap((m) => m.days.map((day) => day.date));

describe("where the thread starts (FR-020)", () => {
  it("shows nothing after the period, and starts at its latest day with a line", () => {
    const thread = threadOf(
      ["2026-12-20", "2026-12-01", "2026-11-28", "2026-11-12"],
      "month",
      "2026-11-30",
    );
    expect(days(thread)).toEqual(["2026-11-28", "2026-11-12"]);
  });

  it("starts at the latest day before a period without lines", () => {
    const thread = threadOf(["2026-12-20", "2026-09-14", "2026-09-02"], "month", "2026-11-30");
    expect(days(thread)).toEqual(["2026-09-14", "2026-09-02"]);
    expect(thread.earlierFrom).toBe("2026-09-14");
  });

  it("is empty before the first line of a life", () => {
    expect(threadOf(["2026-12-20"], "year", "2020-06-01")).toEqual({
      months: [],
      next: null,
      earlierFrom: null,
      hiddenInPeriod: 0,
    });
  });
});

describe("« Plus tôt » (FR-020)", () => {
  const cases: [string, RecapPeriodGranularity, string, string[], string | null][] = [
    ["a day", "day", "2026-12-15", ["2026-12-15", "2026-12-14"], "2026-12-14"],
    [
      "a week inside a month",
      "week",
      "2026-12-16",
      ["2026-12-17", "2026-12-14", "2026-12-13", "2026-12-12"],
      "2026-12-13",
    ],
    // Monday 30 November to Sunday 6 December: the mark falls inside November.
    [
      "a week across two months",
      "week",
      "2026-12-02",
      ["2026-12-03", "2026-11-30", "2026-11-29", "2026-11-02"],
      "2026-11-29",
    ],
    ["a month", "month", "2026-11-30", ["2026-11-01", "2026-10-31"], "2026-10-31"],
    ["a year", "year", "2025-12-31", ["2025-01-01", "2024-12-31"], "2024-12-31"],
    ["the current week", "week", TODAY, ["2026-12-21", "2026-12-20"], "2026-12-20"],
    ["a period without lines", "day", "2026-12-15", ["2026-12-10"], "2026-12-10"],
    ["a period that nothing precedes", "month", TODAY, ["2026-12-01"], null],
  ];

  it.each(cases)("%s", (_name, granularity, day, lines, expected) => {
    const thread = threadOf(lines, granularity, day, { monthCount: 12 });
    expect(thread.earlierFrom).toBe(expected);
  });

  it("waits for the day it goes above to be shown", () => {
    const lines = ["2026-11-20", "2026-10-31"];
    expect(threadOf(lines, "month", "2026-11-30").earlierFrom).toBeNull();
    expect(threadOf(lines, "month", "2026-11-30", { monthCount: 2 }).earlierFrom).toBe(
      "2026-10-31",
    );
  });

  it("goes by the lines the filter keeps", () => {
    const lines = ["2026-11-20", film("2026-11-10"), "2026-11-08"];
    expect(threadOf(lines, "day", "2026-11-20", { chip: "souvenirs" }).earlierFrom).toBe(
      "2026-11-08",
    );
  });
});

describe("the months shown", () => {
  const lines = ["2026-12-20", "2026-12-02", "2026-09-14", "2025-12-31", "2025-06-01"];

  it("skips the months without lines, and names the next one to load", () => {
    const first = threadOf(lines, "week", TODAY);
    expect(months(first)).toEqual(["2026-12"]);
    expect(first.next).toEqual({ year: 2026, month: 9 });

    const third = threadOf(lines, "week", TODAY, { monthCount: 3 });
    expect(months(third)).toEqual(["2026-12", "2026-09", "2025-12"]);
    expect(third.next).toEqual({ year: 2025, month: 6 });
  });

  it("has no next month at the start of the history", () => {
    const thread = threadOf(lines, "week", TODAY, { monthCount: 9 });
    expect(months(thread)).toEqual(["2026-12", "2026-09", "2025-12", "2025-06"]);
    expect(thread.next).toBeNull();
  });

  it("skips the months the filter empties", () => {
    const thread = threadOf(["2026-12-20", film("2026-11-10"), "2026-10-01"], "week", TODAY, {
      chip: "souvenirs",
    });
    expect(thread.next).toEqual({ year: 2026, month: 10 });
  });

  it("is whole unless the period's end cuts it", () => {
    const wholes = (granularity: RecapPeriodGranularity, day: string) =>
      threadOf(["2026-12-20", "2026-12-02", "2026-11-30", "2026-11-05"], granularity, day, {
        monthCount: 2,
      }).months.map((month) => [monthKey(month), month.whole]);

    expect(wholes("day", "2026-12-02")).toEqual([
      ["2026-12", false],
      ["2026-11", true],
    ]);
    expect(wholes("week", "2026-12-02")).toEqual([
      ["2026-12", false],
      ["2026-11", true],
    ]);
    expect(wholes("month", "2026-11-30")).toEqual([["2026-11", true]]);
    expect(wholes("day", "2026-11-30")).toEqual([["2026-11", true]]);
    // The current period ends after today: nothing is left out yet.
    expect(wholes("week", TODAY)[0]).toEqual(["2026-12", true]);
    expect(wholes("day", TODAY)[0]).toEqual(["2026-12", true]);
  });
});

describe("what the filter hides (FR-022)", () => {
  const lines = [
    "2026-12-02",
    film("2026-11-20"),
    achievement("2026-11-19"),
    goal("2026-11-18"),
    "2026-11-17",
    film("2026-10-30"),
  ];

  it("counts the period's hidden lines, réalisations and goals too", () => {
    expect(threadOf(lines, "month", "2026-11-30", { chip: "souvenirs" }).hiddenInPeriod).toBe(3);
  });

  it("is 0 under « Tout »", () => {
    expect(threadOf(lines, "month", "2026-11-30").hiddenInPeriod).toBe(0);
  });

  it("keeps the other lines of a day", () => {
    const thread = threadOf(
      [souvenir("2026-11-20", "Concert"), film("2026-11-20")],
      "month",
      "2026-11-30",
      { chip: "movie" },
    );
    expect(thread.months[0]!.days[0]!.entries).toEqual([film("2026-11-20")]);
    expect(thread.hiddenInPeriod).toBe(1);
  });
});

describe("five years of history", () => {
  const BUDGET_MS = 50;
  let life: Life;
  let ledger: LifeLedger;

  beforeAll(async () => {
    life = await createLife(fiveYears());
    ledger = await createLifeLedger({
      recap: life.recap,
      items: life.items,
      souvenirs: life.souvenirs,
      achievements: life.achievements,
      completedGoals: (range, sources) => life.goalUseCases.listCompleted(range, sources),
      readingDays: () => life.readingDays,
      now: life.now,
    }).load();
  });

  it("changes period, filter and depth fast, without a read", () => {
    life.reads.clear();
    const filter = onlyChip(ALL_TIMELINE_FILTER, "movie");
    const asked = [
      ["week", ledger.today, 1, ALL_TIMELINE_FILTER],
      ["month", "2024-03-31", 1, ALL_TIMELINE_FILTER],
      ["year", "2025-12-31", 60, filter],
    ] as const;
    for (const [granularity, day, monthCount, chosen] of asked) {
      const period = resolvePeriodBounds(periodHolding(day, granularity));
      const started = performance.now();
      const thread = buildLifeThread(ledger, { period, filter: chosen, monthCount });
      expect(performance.now() - started).toBeLessThan(BUDGET_MS);
      expect(thread.months.length).toBeGreaterThan(0);
    }
    expect(life.reads.all()).toEqual({});
  });
});
