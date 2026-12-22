import { describe, expect, it } from "vitest";

import {
  ACHIEVEMENT_RULES,
  type AchievementRule,
  type AchievementRuleInputs,
} from "@/application/memories-growth/achievement-rules";
import {
  achievementId,
  achievementsToCelebrate,
  evaluateAchievements,
  type EvaluateAchievementsDeps,
} from "@/application/memories-growth/evaluate-achievements";
import type { AchievementStore } from "@/application/ports/memories-growth-repositories";
import { achievementTitle } from "@/composition/achievement-titles";
import type { Achievement } from "@/domain/achievement";
import type { RecapAchievement } from "@/domain/recap";
import { updateStoredRow } from "../../helpers/memory-synced-store";

/** 022 FR-079, FR-080: three réalisation rules for compositions. */

const NOW = Date.parse("2026-12-10T11:00:00.000Z");

const rule = (id: string): AchievementRule => {
  const found = ACHIEVEMENT_RULES.find((candidate) => candidate.ruleId === id);
  if (!found) throw new Error(`no ${id} rule`);
  return found;
};

let counter = 0;
function sessionLine(day: string, compositionId = "c1", sessionId?: string): RecapAchievement {
  counter += 1;
  return {
    domainId: "music_track",
    occurredOn: day,
    sortInstant: `${day}T12:00:00.000Z`,
    title: "Nuit claire",
    musicLineKind: "composition_session",
    sourceCompositionId: compositionId,
    sourceCompositionSessionId: sessionId ?? `s-${String(counter).padStart(4, "0")}`,
    deepLinkHref: `/music-practice/compositions/${compositionId}`,
  };
}

function finishedLine(day: string, compositionId: string): RecapAchievement {
  return {
    domainId: "music_track",
    occurredOn: day,
    sortInstant: `${day}T12:00:00.000Z`,
    title: compositionId,
    musicLineKind: "composition_finished",
    sourceCompositionId: compositionId,
    deepLinkHref: `/music-practice/compositions/${compositionId}`,
  };
}

type Released = { id: string; releasedOn: string | null; deletedAt: string | null };

const inputs = (
  domainEvents: RecapAchievement[],
  releasedCompositions: Released[] = [],
): AchievementRuleInputs => ({
  domainEvents,
  seriesIds: new Set(),
  souvenirs: [],
  completedGoals: [],
  realizedIdeas: [],
  releasedCompositions,
  timeZone: "Europe/Paris",
});

function memoryAchievements(): AchievementStore & { rows: Map<string, Achievement> } {
  const rows = new Map<string, Achievement>();
  return {
    rows,
    get: async (id: string) => rows.get(id),
    list: async (includeDeleted = false) =>
      [...rows.values()].filter((row) => includeDeleted || row.deletedAt === null),
    upsert: async (row: Achievement) => {
      rows.set(row.id, row);
      return row;
    },
    update: async (id, change) => updateStoredRow(rows, id, change),
    subscribe: () => () => undefined,
    outbox: async () => [...rows.keys()],
    clearOutbox: async () => undefined,
  };
}

function setup(events: () => RecapAchievement[], released: () => Released[] = () => []) {
  const achievements = memoryAchievements();
  const deps: EvaluateAchievementsDeps = {
    achievements,
    domainEvents: { list: async () => events() },
    items: { query: async () => [] },
    souvenirs: { list: async () => [] },
    compositions: { listCompositions: async () => released() },
    formatTitle: achievementTitle,
    now: () => NOW,
  };
  return { achievements, evaluate: () => evaluateAchievements(deps) };
}

describe("the three composition rules", () => {
  it.each([
    ["composition_sessions", [1, 10, 50, 100, 250]],
    ["compositions_finished", [1, 5, 10, 25, 50]],
    ["compositions_released", [1, 5, 10, 25]],
  ])("%s is version 1, music practice, thresholds %j", (id, thresholds) => {
    expect([rule(id).version, rule(id).metric, [...rule(id).thresholds]]).toEqual([
      1,
      "music_practice",
      thresholds,
    ]);
    expect(rule(id).titleKey).toBe(`progression.achievement.rule.${id}`);
  });

  it("titles each threshold (FR-080)", () => {
    expect(achievementTitle(rule("composition_sessions"), 1)).toBe(
      "Première séance de composition",
    );
    expect(achievementTitle(rule("composition_sessions"), 10)).toBe("10 séances de composition");
    expect(achievementTitle(rule("compositions_finished"), 1)).toBe(
      "Première composition terminée",
    );
    expect(achievementTitle(rule("compositions_finished"), 5)).toBe("5 compositions terminées");
    expect(achievementTitle(rule("compositions_released"), 1)).toBe("Premier morceau sorti");
    expect(achievementTitle(rule("compositions_released"), 25)).toBe("25 morceaux sortis");
  });

  it("counts one event per session, oldest first, without link", () => {
    const events = rule("composition_sessions").countEvents(
      inputs([
        sessionLine("2026-11-03", "c1"),
        sessionLine("2026-11-01", "c1"),
        sessionLine("2026-11-02", "c2"),
        finishedLine("2026-11-04", "c1"),
      ]),
    );
    expect(events.map((event) => event.occurredOn)).toEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
    ]);
    expect(events.every((event) => event.link === undefined)).toBe(true);
  });

  it("counts one event per finished composition", () => {
    const events = rule("compositions_finished").countEvents(
      inputs([
        finishedLine("2026-11-04", "c1"),
        finishedLine("2026-11-06", "c1"),
        finishedLine("2026-11-05", "c2"),
        sessionLine("2026-11-01", "c3"),
      ]),
    );
    expect(events.map((event) => event.occurredOn)).toEqual(["2026-11-04", "2026-11-05"]);
    expect(events.every((event) => event.link === undefined)).toBe(true);
  });

  it("counts live compositions with a release date, on that day, oldest first", () => {
    const events = rule("compositions_released").countEvents(
      inputs(
        [],
        [
          { id: "c2", releasedOn: "2026-11-20", deletedAt: null },
          { id: "c1", releasedOn: "2026-10-02", deletedAt: null },
          { id: "c3", releasedOn: null, deletedAt: null },
          { id: "c4", releasedOn: "2026-09-01", deletedAt: "2026-10-01T10:00:00.000Z" },
        ],
      ),
    );
    expect(events.map((event) => [event.occurredOn, event.link])).toEqual([
      ["2026-10-02", undefined],
      ["2026-11-20", undefined],
    ]);
  });
});

describe("earning them", () => {
  it("earns « Premier morceau sorti » with a deterministic id, on the release day, and keeps it", async () => {
    let released: Released[] = [{ id: "c1", releasedOn: "2026-12-09", deletedAt: null }];
    const { achievements, evaluate } = setup(
      () => [],
      () => released,
    );
    const created = await evaluate();
    const id = await achievementId("compositions_released", 1);
    expect(created.map((row) => [row.id, row.title, row.earnedOn, row.links])).toEqual([
      [id, "Premier morceau sorti", "2026-12-09", []],
    ]);
    expect(achievementsToCelebrate(created, "2026-12-10")).toHaveLength(1);

    // Never revoked: the release date is cleared.
    released = [{ id: "c1", releasedOn: null, deletedAt: null }];
    expect(await evaluate()).toEqual([]);
    expect(achievements.rows.get(id)?.deletedAt).toBeNull();
  });

  it("waits for a release date in the future", async () => {
    const { evaluate } = setup(
      () => [],
      () => [{ id: "c1", releasedOn: "2026-12-20", deletedAt: null }],
    );
    expect(await evaluate()).toEqual([]);
  });

  it("records old sessions silently (backfill outside the 7-day window)", async () => {
    const { evaluate } = setup(() => [sessionLine("2026-10-01")]);
    const created = await evaluate();
    expect(created.map((row) => row.title)).toEqual(["Première séance de composition"]);
    expect(achievementsToCelebrate(created, "2026-12-10")).toEqual([]);
  });
});
