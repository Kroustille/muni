import { describe, expect, it } from "vitest";

import { buildYearInReview, computeBookStats } from "@/application/books/book-stats";
import { countBooksFinishedInYear } from "@/application/books/reading-insights";
import {
  ACHIEVEMENT_RULE_IDS,
  ACHIEVEMENT_RULES,
} from "@/application/memories-growth/achievement-rules";
import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import { evaluateAchievements } from "@/application/memories-growth/evaluate-achievements";
import {
  computeGoalsProgress,
  type ProgressGoal,
} from "@/application/memories-growth/goal-progress";
import { virtualGoalsFrom } from "@/application/memories-growth/virtual-goals";
import {
  ALL_TIMELINE_FILTER,
  createTimelineUseCases,
} from "@/application/memories-growth/timeline";
import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { emptyPlantsRecapRepository } from "@/application/ports/plants-recap-repository";
import {
  countReadingDays,
  createReadingDaysQuery,
} from "@/application/reading-days/reading-days-query";
import { buildRecapSnapshot } from "@/application/recap/build-recap-snapshot";
import type { RecapDeps } from "@/application/recap/contributor-types";
import { loadWeekSentence } from "@/application/today/week-sentence";
import type { Achievement } from "@/domain/achievement";
import { goalMetrics, periodForPreset, type GoalMetric } from "@/domain/goal";
import { updateItem, type Item } from "@/domain/item";
import type { ReadingDay } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { makeItem } from "../../helpers/item-repository.contract";
import { workoutLog } from "../fitness/fixtures";
import { buildGoalCheckin, buildSouvenir } from "../memories-growth/fixtures";
import { InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";
import { buildReadingDay, memoryReadingDayStore } from "./fixtures";

/**
 * SC-005 (026 FR-018): reading evenings are never books read. Every goal, réalisation, year goal,
 * récap count and book figure is the same with and without 300 reading days. The days are handed
 * to every reader that could take them, under the name the app uses (`readingDays`): a reader that
 * starts counting them breaks this test.
 */

const TODAY = "2026-12-22";
const NOW = Date.parse(`${TODAY}T11:00:00.000Z`);
const TZ = "Europe/Paris";
const CREATED = "2026-01-05T10:00:00.000Z";
const YEAR = 2026;
const READING_DAYS = 300;

const uuid = (n: number) => `d0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dayBefore = (days: number) => new Date(NOW - days * 86_400_000).toISOString().slice(0, 10);

/** 14 finished books (this week's included), three being read, and something of every domain. */
function library(): Item[] {
  const finished = Array.from({ length: 14 }, (_, n) =>
    updateItem(
      makeItem({ type: "book", status: "read", title: `Lu ${n}`, pageCount: 200 + n, author: "A" }),
      { finishedOn: dayBefore(n * 25), genres: ["roman"], tags: ["classique"] },
    ),
  );
  return [
    ...finished,
    ...["Dune", "Emma", "Le Nom de la rose"].map((title) =>
      makeItem({ type: "book", status: "reading", title, pageCount: 500, pagesRead: 212 }),
    ),
    makeItem({ type: "movie", status: "watched", mediaKind: "film", watchedAt: dayBefore(3) }),
    updateItem(makeItem({ type: "recipe", title: "Tarte tatin" }), {
      cookedDates: [dayBefore(2)],
    }),
    updateItem(makeItem({ type: "idea", title: "Lac", notes: "Lac", status: "realized" }), {
      fieldsUpdatedAt: { status: `${dayBefore(5)}T10:00:00.000Z` },
    }),
  ];
}

/** 300 distinct evenings over the live books, the finish days of the finished ones included. */
async function readingDays(books: readonly Item[]): Promise<ReadingDay[]> {
  const evenings = Array.from({ length: READING_DAYS }, (_, n) =>
    buildReadingDay({ bookId: books[n % books.length]!.id, readOn: dayBefore(n), page: n + 1 }),
  );
  const finishDays = books.flatMap(({ id, finishedOn }) =>
    finishedOn === null ? [] : [buildReadingDay({ bookId: id, readOn: finishedOn, page: 200 })],
  );
  const rows = await Promise.all([...evenings, ...finishDays]);
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

/** One goal per metric and period, plus the goals counted by hand. */
function goals(): ProgressGoal[] {
  const metricGoals = goalMetrics.flatMap((metric: GoalMetric, m) =>
    (["week", "month", "quarter", "year"] as const).map((kind, k) => ({
      id: uuid(100 + m * 10 + k),
      ...periodForPreset(kind, TODAY),
      targetKind: "domain_count" as const,
      metric,
      targetCount: 12,
    })),
  );
  const manual = (["checkin_count", "done"] as const).map((targetKind, n) => ({
    id: uuid(200 + n),
    ...periodForPreset("year", TODAY),
    targetKind,
    metric: null,
    targetCount: targetKind === "done" ? null : 3,
  }));
  const annual = virtualGoalsFrom({
    readingGoals: [{ year: YEAR, targetCount: 12 }],
    watchGoals: [{ year: YEAR, targetCount: 12 }],
    fromYear: YEAR,
  });
  return [...metricGoals, ...manual, ...annual];
}

async function seed() {
  const items = new InMemoryItemRepository();
  for (const item of library()) await items.put(item, { enqueue: false });
  const books = await items.query({ type: "book" });
  const fitnessWorkouts = new InMemoryFitnessWorkoutRepository();
  fitnessWorkouts.seed([
    workoutLog({ calendarDate: dayBefore(1), completedAt: `${dayBefore(1)}T10:00:00.000Z` }),
  ]);
  const recap: RecapDeps = {
    items,
    fitnessWorkouts,
    musicPractice: {
      ...emptyMusicPracticeRecapRepository,
      listPracticeLogs: async () => [
        {
          id: uuid(1),
          practicedAt: dayBefore(4),
          practiceKind: "structured",
          deletedAt: null,
        },
      ],
    },
    plants: {
      ...emptyPlantsRecapRepository,
      listCareEventsInRange: async (from, to) =>
        [
          {
            id: uuid(3),
            plantId: uuid(4),
            occurredAt: dayBefore(6),
            title: "Monstera",
            subtitleKey: "plants.care.water",
            parentDeleted: false,
          },
        ].filter(() => dayBefore(6) >= from && dayBefore(6) <= to),
    },
  };
  return { items, books, recap };
}

/** Every figure of the app that says how much was done or read. */
async function figures(
  { items, books, recap }: Awaited<ReturnType<typeof seed>>,
  days: ReadingDay[],
) {
  const query = createReadingDaysQuery({ items, days: memoryReadingDayStore(days) });
  const deps = { ...recap, readingDays: query };
  const domainEvents = createDomainEventsQuery(deps);
  const souvenirs = {
    list: async () => [buildSouvenir({ occurredOn: dayBefore(8), createdAt: CREATED })],
  };
  const checkins = {
    list: async () => [buildGoalCheckin({ goalId: uuid(200), occurredOn: dayBefore(9) })],
  };
  const progress = await computeGoalsProgress(goals(), {
    domainEvents,
    souvenirs,
    checkins,
    today: TODAY,
    timeZone: TZ,
    readingDays: query,
  } as Parameters<typeof computeGoalsProgress>[1]);

  const earned: Achievement[] = [];
  await evaluateAchievements({
    achievements: {
      get: async () => undefined,
      list: async () => [],
      upsert: async (row: Achievement) => {
        earned.push(row);
        return row;
      },
    },
    domainEvents,
    items,
    souvenirs,
    completedGoals: async () =>
      [...progress].flatMap(([goalId, { completedOn }]) =>
        completedOn === null ? [] : [{ goalId, title: goalId, completedOn }],
      ),
    codeProjects: {
      listProjects: async () => [{ id: uuid(5), createdAt: CREATED, deletedAt: null }],
    },
    compositions: {
      listCompositions: async () => [{ id: uuid(6), releasedOn: dayBefore(10), deletedAt: null }],
    },
    formatTitle: (rule, threshold) => `${rule.ruleId} ${threshold}`,
    now: () => NOW,
    readingDays: query,
  } as Parameters<typeof evaluateAchievements>[0]);

  const allDays = new Set(days.map((row) => row.readOn));
  const { longestStreak, ...review } = buildYearInReview(books, YEAR, TZ, allDays);
  const recaps = await Promise.all(
    (["week", "month", "year"] as const).map((granularity) =>
      buildRecapSnapshot({
        period: { granularity, anchorDate: TODAY, timeZone: TZ },
        deps,
        todayDateKey: TODAY,
      }),
    ),
  );
  const timeline = createTimelineUseCases({
    souvenirs: { ...souvenirs, subscribe: () => () => {} },
    achievements: { list: async () => earned, subscribe: () => () => {} },
    domainEvents,
    readingDays: query,
    now: () => NOW,
  });
  const month = await timeline.listTimelineMonth({
    year: YEAR,
    month: 12,
    filter: ALL_TIMELINE_FILTER,
  });
  const entries = month.days.flatMap((day) => day.entries);
  const week = await loadWeekSentence(deps, TODAY, TZ, query);
  const lines = await query.list({ startDate: "0001-01-01", endDate: TODAY });

  return {
    /** Must not move. */
    read: {
      goals: Object.fromEntries(progress),
      achievements: earned,
      yearGoal: countBooksFinishedInYear(books, YEAR, TZ),
      stats: computeBookStats(books, YEAR, TZ),
      review,
      recaps,
      finishedLines: entries.filter((entry) => entry.kind !== "reading"),
      weekBooks: week?.activities.find((activity) => activity.kind === "book"),
    },
    /** Must move: the proof that the 300 days were there. */
    looksBack: {
      days: countReadingDays(lines),
      lines: entries.filter((entry) => entry.kind === "reading").length,
      week: week?.activities.find((activity) => activity.kind === "readingDay"),
      longestStreak,
    },
  };
}

describe("reading days never count as books read (026 SC-005)", () => {
  it("leaves every goal, réalisation, year goal and book figure identical with 300 days", async () => {
    const seeded = await seed();
    const without = await figures(seeded, []);
    const rows = await readingDays(seeded.books);
    expect(rows.length).toBeGreaterThanOrEqual(READING_DAYS);
    const withDays = await figures(seeded, rows);

    expect(withDays.read).toEqual(without.read);

    // The days are really there for the readers that show them.
    expect(without.looksBack).toEqual({ days: 0, lines: 0, week: undefined, longestStreak: 0 });
    expect(withDays.looksBack.days).toBeGreaterThanOrEqual(READING_DAYS);
    expect(withDays.looksBack.lines).toBeGreaterThan(0);
    expect(withDays.looksBack.week).toMatchObject({ kind: "readingDay" });
    expect(withDays.looksBack.longestStreak).toBeGreaterThanOrEqual(READING_DAYS);
  });

  it("compares real figures: books count in each of them", async () => {
    const { read } = await figures(await seed(), []);
    const inYear = library().filter((item) => item.finishedOn?.startsWith(`${YEAR}-`)).length;
    expect(inYear).toBeGreaterThan(10);
    expect(read.yearGoal).toBe(inYear);
    expect(read.review.booksRead).toBe(inYear);
    expect(read.goals[`reading_goal:${YEAR}`]).toMatchObject({ count: inYear, isComplete: true });
    expect(read.recaps[2]!.sections.find((row) => row.domainId === "book")?.count).toBe(inYear);
    expect(read.weekBooks).toEqual({ kind: "book", count: 1 });
    expect(read.achievements.map((row) => row.title)).toContain("books_read 10");

    // Every metric counts something, so none is compared 0 with 0.
    const counts = goals()
      .filter((goal) => goal.startDate === `${YEAR}-01-01` && goal.targetKind === "domain_count")
      .map((goal) => [goal.metric, read.goals[goal.id]!.count > 0]);
    expect(counts).toEqual(counts.map(([metric]) => [metric, true]));
    expect(new Set(counts.map(([metric]) => metric))).toEqual(new Set(goalMetrics));
    expect(ACHIEVEMENT_RULES.map((rule) => rule.ruleId).sort()).toEqual(
      [...ACHIEVEMENT_RULE_IDS].sort(),
    );
  });
});
