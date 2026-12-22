import { describe, expect, it, vi } from "vitest";

import {
  createMemoriesHighlightsQuery,
  HIGHLIGHTS_SOUVENIR_LIMIT,
  highlightsTimelineHref,
  selectHighlights,
} from "@/application/memories-growth/highlights";
import type { CompletedGoal } from "@/application/memories-growth/timeline";
import type { Achievement } from "@/domain/achievement";
import type { Souvenir } from "@/domain/souvenir";

import { buildAchievement, buildSouvenir } from "./fixtures";

const MARCH = { startDate: "2026-03-01", endDate: "2026-03-31" };

let nextId = 0;
const id = () => `a1111111-2222-4333-8444-${String(++nextId).padStart(12, "0")}`;

function souvenir(occurredOn: string, overrides: Partial<Souvenir> = {}): Souvenir {
  return buildSouvenir({ id: id(), occurredOn, title: `Souvenir du ${occurredOn}`, ...overrides });
}

function achievement(earnedOn: string, overrides: Partial<Achievement> = {}): Achievement {
  return buildAchievement({
    id: id(),
    earnedOn,
    title: `Réalisation du ${earnedOn}`,
    ...overrides,
  });
}

function goal(completedOn: string, title = `Objectif du ${completedOn}`): CompletedGoal {
  return { goalId: id(), title, completedOn };
}

describe("selectHighlights", () => {
  it("keeps the period's souvenirs, favourites first, then the newest", () => {
    const early = souvenir("2026-03-02");
    const late = souvenir("2026-03-28");
    const favourite = souvenir("2026-03-10", { favourite: true });
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: [early, souvenir("2026-02-28"), late, favourite, souvenir("2026-04-01")],
      achievements: [],
      goalsCompleted: [],
    });
    expect(highlights?.souvenirs.map((row) => row.id)).toEqual([favourite.id, late.id, early.id]);
    expect(highlights?.moreSouvenirs).toBe(0);
  });

  it("orders favourites among themselves newest first, and same-day souvenirs by creation", () => {
    const older = souvenir("2026-03-05", { favourite: true });
    const newer = souvenir("2026-03-20", { favourite: true });
    const morning = souvenir("2026-03-12", { createdAt: "2026-03-12T08:00:00.000Z" });
    const evening = souvenir("2026-03-12", { createdAt: "2026-03-12T21:00:00.000Z" });
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: [morning, older, evening, newer],
      achievements: [],
      goalsCompleted: [],
    });
    expect(highlights?.souvenirs.map((row) => row.id)).toEqual([
      newer.id,
      older.id,
      evening.id,
      morning.id,
    ]);
  });

  it("caps souvenirs at 10 and counts the rest for « Voir dans le fil de vie »", () => {
    const many = Array.from({ length: 13 }, (_, index) =>
      souvenir(`2026-03-${String(index + 1).padStart(2, "0")}`),
    );
    const favourite = souvenir("2026-03-01", { favourite: true });
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: [...many, favourite],
      achievements: [],
      goalsCompleted: [],
      souvenirLimit: HIGHLIGHTS_SOUVENIR_LIMIT,
    });
    expect(HIGHLIGHTS_SOUVENIR_LIMIT).toBe(10);
    expect(highlights?.souvenirs).toHaveLength(10);
    expect(highlights?.souvenirs[0]?.id).toBe(favourite.id);
    expect(highlights?.moreSouvenirs).toBe(4);
  });

  it("keeps every souvenir without a limit (027: the Fil de vie counts the rest itself)", () => {
    const many = Array.from({ length: 13 }, () => souvenir("2026-03-10"));
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: many,
      achievements: [],
      goalsCompleted: [],
    });
    expect(highlights?.souvenirs).toHaveLength(13);
    expect(highlights?.moreSouvenirs).toBe(0);
  });

  it("adds the réalisations earned and the goals reached in the period, newest first", () => {
    const first = achievement("2026-03-03");
    const second = achievement("2026-03-25");
    const reachedEarly = goal("2026-03-09");
    const reachedLate = goal("2026-03-30");
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: [],
      achievements: [first, achievement("2026-02-27"), second],
      goalsCompleted: [reachedEarly, goal("2026-04-02"), reachedLate],
    });
    expect(highlights?.souvenirs).toEqual([]);
    expect(highlights?.achievements.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(highlights?.goalsCompleted).toEqual([reachedLate, reachedEarly]);
  });

  it("leaves out deleted souvenirs and réalisations", () => {
    const highlights = selectHighlights({
      ...MARCH,
      souvenirs: [souvenir("2026-03-04", { deletedAt: "2026-03-05T10:00:00.000Z" })],
      achievements: [achievement("2026-03-04", { deletedAt: "2026-03-05T10:00:00.000Z" })],
      goalsCompleted: [],
    });
    expect(highlights).toBeUndefined();
  });

  it("is undefined when the period holds nothing (the section stays hidden)", () => {
    expect(
      selectHighlights({ ...MARCH, souvenirs: [], achievements: [], goalsCompleted: [] }),
    ).toBeUndefined();
  });
});

describe("createMemoriesHighlightsQuery", () => {
  function setup() {
    const favourite = souvenir("2026-03-10", { favourite: true });
    const deps = {
      souvenirs: { list: vi.fn(async () => [favourite, souvenir("2026-01-02")]) },
      achievements: { list: vi.fn(async () => [achievement("2026-03-11")]) },
      completedGoals: vi.fn(async () => [goal("2026-03-12")]),
    };
    return { deps, favourite, query: createMemoriesHighlightsQuery(deps) };
  }

  it("answers for a month and for a year", async () => {
    const { query, favourite, deps } = setup();
    const month = await query.forPeriod({ granularity: "month", ...MARCH });
    expect(month?.souvenirs.map((row) => row.id)).toEqual([favourite.id]);
    expect(month?.achievements).toHaveLength(1);
    expect(month?.goalsCompleted).toHaveLength(1);
    expect(deps.completedGoals).toHaveBeenCalledWith(MARCH);

    const year = await query.forPeriod({
      granularity: "year",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    expect(year?.souvenirs).toHaveLength(2);
  });

  it("has nothing for a day or a week, without reading the stores", async () => {
    const { query, deps } = setup();
    expect(await query.forPeriod({ granularity: "day", ...MARCH })).toBeUndefined();
    expect(await query.forPeriod({ granularity: "week", ...MARCH })).toBeUndefined();
    expect(deps.souvenirs.list).not.toHaveBeenCalled();
    expect(deps.achievements.list).not.toHaveBeenCalled();
    expect(deps.completedGoals).not.toHaveBeenCalled();
  });

  it("works without goals, and keeps going when goal progress fails", async () => {
    const { deps } = setup();
    const withoutGoals = createMemoriesHighlightsQuery({
      souvenirs: deps.souvenirs,
      achievements: deps.achievements,
    });
    expect(
      (await withoutGoals.forPeriod({ granularity: "month", ...MARCH }))?.goalsCompleted,
    ).toEqual([]);

    const failing = createMemoriesHighlightsQuery({
      ...deps,
      completedGoals: async () => {
        throw new Error("goal store unavailable");
      },
    });
    const highlights = await failing.forPeriod({ granularity: "month", ...MARCH });
    expect(highlights?.souvenirs).toHaveLength(1);
    expect(highlights?.goalsCompleted).toEqual([]);
  });
});

describe("highlightsTimelineHref", () => {
  it("opens the Fil de vie at the period's last month (it never goes past today)", () => {
    expect(highlightsTimelineHref(MARCH)).toBe("/souvenirs?month=2026-03");
    expect(highlightsTimelineHref({ startDate: "2025-01-01", endDate: "2025-12-31" })).toBe(
      "/souvenirs?month=2025-12",
    );
  });
});
