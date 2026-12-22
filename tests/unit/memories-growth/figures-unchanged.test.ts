import { describe, expect, it } from "vitest";

import {
  ACHIEVEMENT_RULE_IDS,
  type AchievementRuleId,
} from "@/application/memories-growth/achievement-rules";
import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import { evaluateAchievements } from "@/application/memories-growth/evaluate-achievements";
import type { GoalListEntry } from "@/application/memories-growth/goal-use-cases";
import { countReadingDays } from "@/application/reading-days/reading-days-query";
import { loadWeekSentence, weekActivityKind } from "@/application/today/week-sentence";
import type { Achievement } from "@/domain/achievement";
import { goalMetrics } from "@/domain/goal";
import { CountingStore, createLife, LIFE_TODAY, LIFE_ZONE, seededYear } from "./life-fixtures";

/**
 * SC-008 (027 FR-023): goals, réalisations and « Ta semaine » count exactly what they counted
 * before the life ledger. Every expected value is a literal taken from the code of main d13cbf1,
 * before any 027 change to what they read. If one moves, the code is wrong: never the literal.
 */

const ALL_TIME = { startDate: "0001-01-01", endDate: LIFE_TODAY };
const life = async () => createLife(await seededYear());

describe("goals on the seeded year", () => {
  it("keeps the progress and the completion day of each", async () => {
    const { goalUseCases } = await life();
    const { active, completed, ended, archived } = await goalUseCases.listGoals();
    const figures = (entries: readonly GoalListEntry[]) =>
      entries.map(({ goal, progress }) => [
        "title" in goal ? goal.title : goal.id,
        goal.metric,
        progress.count,
        progress.target,
        progress.completedOn,
      ]);

    expect(figures(active)).toEqual([
      ["Bouger en semaine 50", "fitness", 1, 3, null],
      ["30 souvenirs", "souvenirs", 22, 30, null],
      ["Cuisiner 12 fois", "recipes", 8, 12, null],
      ["Lire en 2027", "books", 0, 5, null],
    ]);
    expect(figures(completed)).toEqual([
      // Films, episodes and finished series; the 003 year goal leaves the episodes out.
      ["Voir 5 films ou épisodes", "movies", 9, 5, "2026-11-21"],
      ["50 séances de sport", "fitness", 58, 50, "2026-10-21"],
      ["Repeindre la cuisine", null, 1, 1, "2026-10-18"],
      ["reading_goal:2026", "books", 14, 12, "2026-10-16"],
      ["watch_goal:2026", "movies", 30, 25, "2026-10-09"],
      ["Appeler mamie", null, 4, 3, "2026-09-06"],
      ["Lire 10 livres", "books", 14, 10, "2026-08-25"],
      ["Prendre soin des plantes cet été", "plants", 13, 10, "2026-08-24"],
      ["Jouer 40 fois", "music_practice", 72, 40, "2026-07-18"],
    ]);
    expect(figures(archived)).toEqual([["Objectif archivé", "books", 1, 1, "2026-11-11"]]);
    expect(ended).toEqual([]);

    const metrics = [...active, ...completed].flatMap(({ goal }) => goal.metric ?? []);
    expect([...new Set(metrics)].sort()).toEqual([...goalMetrics].sort());
  });

  it("keeps the goals reached, as the Fil de vie and the réalisations ask for them", async () => {
    const { goalUseCases } = await life();
    const reached = async (range: typeof ALL_TIME) =>
      (await goalUseCases.listCompleted(range)).map((goal) => [goal.completedOn, goal.title]);

    expect(await reached(ALL_TIME)).toEqual([
      ["2026-07-18", "Jouer 40 fois"],
      ["2026-08-24", "Prendre soin des plantes cet été"],
      ["2026-08-25", "Lire 10 livres"],
      ["2026-09-06", "Appeler mamie"],
      ["2026-10-18", "Repeindre la cuisine"],
      ["2026-10-21", "50 séances de sport"],
      ["2026-11-11", "Objectif archivé"],
      ["2026-11-21", "Voir 5 films ou épisodes"],
    ]);
    expect(await reached({ startDate: "2026-10-18", endDate: "2026-10-31" })).toEqual([
      ["2026-10-18", "Repeindre la cuisine"],
      ["2026-10-21", "50 séances de sport"],
    ]);
  });
});

describe("réalisations on the seeded year", () => {
  it("keeps every one of them, with its day", async () => {
    const { recap, items, souvenirs, goalUseCases, projects, rows, now } = await life();
    const earned = await evaluateAchievements({
      achievements: new CountingStore<Achievement>(rows.achievements),
      domainEvents: createDomainEventsQuery(recap()),
      items,
      souvenirs,
      completedGoals: (range) => goalUseCases.listCompleted(range),
      codeProjects: { listProjects: () => projects.list(true) },
      compositions: { listCompositions: async () => rows.compositions },
      formatTitle: (rule, threshold) => `${rule.ruleId} ${threshold}`,
      now,
    });
    const days: Partial<Record<AchievementRuleId, Record<number, string>>> = {};
    for (const { ruleId, threshold, earnedOn } of earned) {
      (days[ruleId as AchievementRuleId] ??= {})[threshold!] = earnedOn;
    }

    expect(days).toEqual({
      books_read: { 1: "2026-01-29", 10: "2026-08-25" },
      movies_watched: { 1: "2026-01-18", 10: "2026-05-06" },
      recipes_cooked: { 1: "2026-04-04", 10: "2026-06-24" },
      workouts_completed: { 1: "2025-12-31", 10: "2026-02-23", 50: "2026-10-15" },
      practice_sessions: { 1: "2026-01-11", 10: "2026-04-11" },
      souvenirs_added: { 1: "2026-01-04", 10: "2026-04-29" },
      goals_completed: { 1: "2026-07-18", 5: "2026-10-18" },
      // The 10th is the idea of a deleted project: a free idea again.
      ideas_realized: { 1: "2026-03-08", 10: "2026-11-04" },
      code_projects_added: { 1: "2026-01-15" },
      // Days held only by a project idea count as days of code.
      code_progress_days: { 10: "2026-04-18", 50: "2026-11-20" },
      composition_sessions: { 1: "2025-12-26", 10: "2026-04-13" },
      compositions_finished: { 1: "2026-03-24", 5: "2026-09-20" },
      compositions_released: { 1: "2026-06-12" },
    });
    // A rule added later must join the seeded year, or this net has a hole.
    expect(Object.keys(days).sort()).toEqual([...ACHIEVEMENT_RULE_IDS].sort());
  });
});

describe("« Ta semaine » on the seeded year", () => {
  it.each([
    // The film dated tomorrow is in: the week runs to Sunday.
    ["2026-12-09", { movie: 2, episode: 1, readingDay: 2 }, 12],
    ["2026-11-18", { episode: 2, readingDay: 5, codeProject: 2 }, 14],
    ["2026-09-16", { movie: 1, readingDay: 5, recipe: 2 }, 15],
    ["2026-05-20", { readingDay: 5, workout: 2, plantCare: 2 }, 15],
  ])("keeps the week of %s", async (day, counts, total) => {
    const { recap, readingDays } = await life();
    expect(await loadWeekSentence(recap(), day, LIFE_ZONE, readingDays)).toEqual({
      activities: Object.entries(counts).map(([kind, count]) => ({ kind, count })),
      total,
      closing: true,
    });
  });
});

describe("what all three read", () => {
  it("keeps the number of lines of every kind the contributors give", async () => {
    const { recap } = await life();
    const lines = await createDomainEventsQuery(recap()).list({ ...ALL_TIME, timeZone: LIFE_ZONE });
    const counts: Record<string, number> = {};
    for (const line of lines) {
      const kind = weekActivityKind(line);
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    expect(counts).toEqual({
      book: 14,
      movie: 30,
      episode: 17,
      track: 17,
      practice: 34,
      compositionSession: 30,
      composition: 7,
      djSet: 2,
      recipe: 36,
      workout: 59,
      plantCare: 43,
      // 51 recorded days, and 4 held only by an idea.
      codeProject: 55,
    });
  });

  it("was seeded with reading days: they move no goal, no réalisation, no line above", async () => {
    const { readingDays } = await life();
    expect(countReadingDays(await readingDays.list(ALL_TIME))).toBe(224);
  });
});
