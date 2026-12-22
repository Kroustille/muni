import { describe, expect, it } from "vitest";

import {
  ACHIEVEMENT_RULES,
  type AchievementRule,
  type AchievementRuleInputs,
} from "@/application/memories-growth/achievement-rules";
import {
  achievementId,
  evaluateAchievements,
  type EvaluateAchievementsDeps,
} from "@/application/memories-growth/evaluate-achievements";
import type { AchievementStore } from "@/application/ports/memories-growth-repositories";
import { achievementTitle } from "@/composition/achievement-titles";
import type { Achievement } from "@/domain/achievement";
import type { Item } from "@/domain/item";

import { updateStoredRow } from "../../helpers/memory-synced-store";
import { buildIdea } from "../ideas/fixtures";

/** 021 T2143 (FR-048): the réalisation rule `ideas_realized`. */

const NOW = Date.parse("2026-12-10T11:00:00.000Z");

const rule = (): AchievementRule => {
  const found = ACHIEVEMENT_RULES.find((candidate) => candidate.ruleId === "ideas_realized");
  if (!found) throw new Error("no ideas_realized rule");
  return found;
};

/** A réalisée idea whose state stamp is `instant` (HLC stamp, as the device writes it). */
function realized(text: string, instant: string, extra: Partial<Item> = {}): Item {
  const idea = buildIdea({ notes: text, status: "realized" });
  return {
    ...idea,
    fieldsUpdatedAt: { ...idea.fieldsUpdatedAt, status: `${Date.parse(instant)}-0-dev1` },
    ...extra,
  };
}

const inputs = (realizedIdeas: Item[]): AchievementRuleInputs => ({
  domainEvents: [],
  seriesIds: new Set(),
  souvenirs: [],
  completedGoals: [],
  realizedIdeas,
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

function setup(ideas: () => Item[]) {
  const achievements = memoryAchievements();
  const deps: EvaluateAchievementsDeps = {
    achievements,
    domainEvents: { list: async () => [] },
    // Like the IndexedDB query: live rows only, filtered by type and status.
    items: {
      query: async (query = {}) =>
        ideas().filter(
          (item) =>
            item.deletedAt === null &&
            (query.type === undefined || item.type === query.type) &&
            (query.status === undefined || item.status === query.status),
        ),
    },
    souvenirs: { list: async () => [] },
    formatTitle: achievementTitle,
    now: () => NOW,
  };
  return { achievements, evaluate: () => evaluateAchievements(deps) };
}

describe("ideas_realized (FR-048)", () => {
  it("is version 1 with thresholds 1, 10, 25, 50, 100", () => {
    expect([rule().version, rule().metric, [...rule().thresholds]]).toEqual([
      1,
      "ideas_realized",
      [1, 10, 25, 50, 100],
    ]);
    expect(rule().titleKey).toBe("progression.achievement.rule.ideas_realized");
  });

  it("titles « Première idée réalisée », then « {count} idées réalisées »", () => {
    expect(achievementTitle(rule(), 1)).toBe("Première idée réalisée");
    expect(achievementTitle(rule(), 10)).toBe("10 idées réalisées");
    expect(achievementTitle(rule(), 100)).toBe("100 idées réalisées");
  });

  it("counts realised ideas on the Europe/Paris day of their state stamp, oldest first, without link", () => {
    const late = realized("Herbier", "2026-11-03T08:00:00.000Z");
    // 23:30 UTC on 1 November is 2 November in Paris.
    const night = realized("Poterie", "2026-11-01T23:30:00.000Z");
    const early = realized("Banc", "2026-10-20T09:00:00.000Z");
    const events = rule().countEvents(inputs([late, night, early]));
    expect(events.map((event) => event.occurredOn)).toEqual([
      "2026-10-20",
      "2026-11-02",
      "2026-11-03",
    ]);
    expect(events.every((event) => event.link === undefined)).toBe(true);
  });

  it("orders same-day realisations by instant, then id", () => {
    const evening = realized("Soir", "2026-11-05T19:00:00.000Z");
    const morning = realized("Matin", "2026-11-05T07:00:00.000Z");
    const events = rule().countEvents(inputs([evening, morning]));
    expect(events.map((event) => event.sortKey.split("|")[1])).toEqual([morning.id, evening.id]);
  });

  it("ignores deleted, open, archived ideas and other items", () => {
    const deleted = realized("Supprimée", "2026-11-05T07:00:00.000Z", {
      deletedAt: "2026-11-06T07:00:00.000Z",
    });
    const reopened = {
      ...realized("Rouverte", "2026-11-05T07:00:00.000Z"),
      status: "open" as const,
    };
    const archived = buildIdea({ notes: "Archivée", status: "archived" });
    const book = {
      ...realized("Livre", "2026-11-05T07:00:00.000Z"),
      type: "book" as const,
      status: "read" as const,
    };
    expect(rule().countEvents(inputs([deleted, reopened, archived, book]))).toEqual([]);
  });

  it("earns « Première idée réalisée » with a deterministic id and keeps it when the idea is reopened", async () => {
    let ideas = [realized("Banc", "2026-12-09T09:00:00.000Z")];
    const { achievements, evaluate } = setup(() => ideas);

    const created = await evaluate();
    const id = await achievementId("ideas_realized", 1);
    expect(created.map((row) => [row.id, row.title, row.earnedOn, row.links])).toEqual([
      [id, "Première idée réalisée", "2026-12-09", []],
    ]);

    ideas = ideas.map((idea) => ({ ...idea, status: "open" }));
    expect(await evaluate()).toEqual([]);
    expect(achievements.rows.get(id)?.deletedAt).toBeNull();
  });
});
