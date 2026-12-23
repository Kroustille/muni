import { describe, expect, it } from "vitest";

import {
  ACHIEVEMENT_RULES,
  type AchievementRule,
  type AchievementRuleInputs,
} from "@/application/memories-growth/achievement-rules";
import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import type { DomainEventsQuery } from "@/application/memories-growth/domain-events";
import {
  achievementId,
  achievementsToCelebrate,
  evaluateAchievements,
  type EvaluateAchievementsDeps,
} from "@/application/memories-growth/evaluate-achievements";
import type { CompletedGoal } from "@/application/memories-growth/timeline";
import type { AchievementStore } from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import { deterministicUuid, MEMORIES_NAMESPACE } from "@/domain/deterministic-uuid";
import { updateItem, type Item } from "@/domain/item";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import { updateStoredRow } from "../../helpers/memory-synced-store";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import { buildAchievement, buildSouvenir } from "./fixtures";

/** 2026-12-09 at noon in Paris. */
const NOW = Date.UTC(2026, 11, 9, 11, 0, 0);
const TODAY = "2026-12-09";

let counter = 0;
const uuid = (): string => `e0000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`;

function memoryAchievements(initial: Achievement[] = []): AchievementStore & {
  rows: Map<string, Achievement>;
  writes: number;
} {
  const rows = new Map(initial.map((row) => [row.id, row]));
  const store = {
    rows,
    writes: 0,
    get: async (id: string) => rows.get(id),
    list: async (includeDeleted = false) =>
      [...rows.values()].filter((row) => includeDeleted || row.deletedAt === null),
    upsert: async (row: Achievement) => {
      store.writes += 1;
      rows.set(row.id, row);
      return row;
    },
    update: async (id: string, change: (current: Achievement) => Achievement | null) =>
      updateStoredRow(rows, id, change, () => (store.writes += 1)),
    subscribe: () => () => undefined,
    outbox: async () => [...rows.keys()],
    clearOutbox: async () => undefined,
  };
  return store;
}

function event(
  domainId: RecapDomainId,
  occurredOn: string,
  overrides: Partial<RecapAchievement> = {},
): RecapAchievement {
  return {
    domainId,
    occurredOn,
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    title: `${domainId} ${occurredOn}`,
    sourceItemId: uuid(),
    ...overrides,
  };
}

function fixedEvents(events: RecapAchievement[]): DomainEventsQuery {
  return {
    async list(range, domains) {
      return events.filter(
        (e) =>
          e.occurredOn >= range.startDate &&
          e.occurredOn <= range.endDate &&
          (domains === undefined || domains.includes(e.domainId)),
      );
    },
  };
}

/** `count` events of `domainId`, one per day ending on `lastDay`. */
function dailyEvents(domainId: RecapDomainId, count: number, lastDay = TODAY): RecapAchievement[] {
  const [y, m, d] = lastDay.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(Date.UTC(y!, m! - 1, d! - (count - 1 - index))).toISOString().slice(0, 10);
    return event(domainId, day);
  });
}

const titleOf = (rule: AchievementRule, threshold: number): string => `${rule.ruleId}:${threshold}`;

function setup(
  options: {
    events?: RecapAchievement[];
    domainEvents?: DomainEventsQuery;
    series?: string[];
    souvenirs?: Souvenir[];
    achievements?: Achievement[];
    completedGoals?: EvaluateAchievementsDeps["completedGoals"];
    now?: () => number;
  } = {},
) {
  const achievements = memoryAchievements(options.achievements ?? []);
  const seriesItems = (options.series ?? []).map(
    (id) => ({ ...makeItem({ type: "movie" }), id, mediaKind: "series" }) as Item,
  );
  const deps: EvaluateAchievementsDeps = {
    achievements,
    domainEvents: options.domainEvents ?? fixedEvents(options.events ?? []),
    items: { query: async () => seriesItems },
    souvenirs: { list: async () => options.souvenirs ?? [] },
    completedGoals: options.completedGoals,
    formatTitle: titleOf,
    now: options.now ?? (() => NOW),
  };
  return { deps, achievements, evaluate: () => evaluateAchievements(deps) };
}

function rule(id: string): AchievementRule {
  const found = ACHIEVEMENT_RULES.find((candidate) => candidate.ruleId === id);
  if (!found) throw new Error(`no rule ${id}`);
  return found;
}

const emptyInputs: AchievementRuleInputs = {
  domainEvents: [],
  seriesIds: new Set(),
  souvenirs: [],
  completedGoals: [],
  realizedIdeas: [],
  timeZone: "Europe/Paris",
};

describe("achievement rules v1 (research R7)", () => {
  it("defines the v1 table with stable ids and thresholds", () => {
    expect(
      ACHIEVEMENT_RULES.map((r) => [r.ruleId, r.version, r.metric, [...r.thresholds]]),
    ).toEqual([
      ["books_read", 1, "books", [1, 10, 25, 50, 100, 250]],
      ["movies_watched", 1, "movies", [1, 10, 50, 100, 250]],
      ["recipes_cooked", 1, "recipes", [1, 10, 25, 50]],
      ["workouts_completed", 1, "fitness", [1, 10, 50, 100, 250]],
      ["practice_sessions", 1, "music_practice", [1, 10, 50, 100]],
      ["souvenirs_added", 1, "souvenirs", [1, 10, 50, 100]],
      ["goals_completed", 1, "goals_completed", [1, 5, 10]],
      ["ideas_realized", 1, "ideas_realized", [1, 10, 25, 50, 100]],
      ["code_projects_added", 1, "code_projects", [1]],
      ["code_progress_days", 1, "code_progress", [10, 50, 100, 250, 500]],
      ["composition_sessions", 1, "music_practice", [1, 10, 50, 100, 250]],
      ["compositions_finished", 1, "music_practice", [1, 5, 10, 25, 50]],
      ["compositions_released", 1, "music_practice", [1, 5, 10, 25]],
    ]);
    for (const r of ACHIEVEMENT_RULES) {
      expect(r.titleKey).toBe(`progression.achievement.rule.${r.ruleId}`);
    }
  });

  it("counts books oldest first, linking each to its book", () => {
    const later = event("book", "2026-03-02", { sourceItemId: "b2" });
    const earlier = event("book", "2026-01-10", { sourceItemId: "b1" });
    const events = rule("books_read").countEvents({
      ...emptyInputs,
      domainEvents: [later, earlier, event("movie", "2026-01-01")],
    });
    expect(events.map((e) => [e.occurredOn, e.link])).toEqual([
      ["2026-01-10", { kind: "item", id: "b1" }],
      ["2026-03-02", { kind: "item", id: "b2" }],
    ]);
  });

  it("orders same-day events by instant so the N-th is stable", () => {
    const evening = event("book", TODAY, {
      sortInstant: `${TODAY}T20:00:00.000Z`,
      sourceItemId: "late",
    });
    const morning = event("book", TODAY, {
      sortInstant: `${TODAY}T08:00:00.000Z`,
      sourceItemId: "early",
    });
    const events = rule("books_read").countEvents({
      ...emptyInputs,
      domainEvents: [evening, morning],
    });
    expect(events.map((e) => e.link?.id)).toEqual(["early", "late"]);
  });

  it("counts films only: no episode lines, no finished series, one line per film", () => {
    const events = rule("movies_watched").countEvents({
      ...emptyInputs,
      seriesIds: new Set(["series-1"]),
      domainEvents: [
        event("movie", "2026-02-01", { sourceItemId: "film-1" }),
        event("movie", "2026-02-03", { sourceItemId: "film-1" }),
        event("movie", "2026-02-02", { sourceItemId: "series-1" }),
        event("movie", "2026-02-02", { sourceItemId: "series-2", subtitle: "S1E2" }),
        event("movie", "2026-02-05", { sourceItemId: "film-2" }),
      ],
    });
    expect(events.map((e) => [e.occurredOn, e.link?.id])).toEqual([
      ["2026-02-01", "film-1"],
      ["2026-02-05", "film-2"],
    ]);
  });

  it("counts distinct recipes on the day each was first cooked", () => {
    const events = rule("recipes_cooked").countEvents({
      ...emptyInputs,
      domainEvents: [
        event("recipe", "2026-05-03", { sourceItemId: "tarte" }),
        event("recipe", "2026-04-01", { sourceItemId: "tarte" }),
        event("recipe", "2026-04-20", { sourceItemId: "soupe" }),
      ],
    });
    expect(events.map((e) => [e.occurredOn, e.link?.id])).toEqual([
      ["2026-04-01", "tarte"],
      ["2026-04-20", "soupe"],
    ]);
  });

  it("counts completed workouts and practice sessions", () => {
    const workouts = rule("workouts_completed").countEvents({
      ...emptyInputs,
      domainEvents: [
        event("fitness", "2026-06-01", { sourceItemId: undefined, sourceWorkoutId: "w1" }),
      ],
    });
    expect(workouts.map((e) => e.link)).toEqual([{ kind: "fitness_workout", id: "w1" }]);

    const practice = rule("practice_sessions").countEvents({
      ...emptyInputs,
      domainEvents: [
        event("music_track", "2026-06-02", { musicLineKind: "practice_session" }),
        event("music_track", "2026-06-03", { musicLineKind: "improvisation" }),
        event("music_track", "2026-06-04", { musicLineKind: "listened" }),
        event("music_track", "2026-06-05", { musicLineKind: "dj_performed" }),
        // 022 FR-078: composition sessions have their own rule.
        event("music_track", "2026-06-06", { musicLineKind: "composition_session" }),
      ],
    });
    expect(practice.map((e) => [e.occurredOn, e.link])).toEqual([
      ["2026-06-02", undefined],
      ["2026-06-03", undefined],
    ]);
  });

  it("counts live souvenirs on the day they were added (Paris), not the day they recall", () => {
    const events = rule("souvenirs_added").countEvents({
      ...emptyInputs,
      souvenirs: [
        buildSouvenir({
          id: uuid(),
          occurredOn: "2019-07-14",
          createdAt: "2026-12-08T23:30:00.000Z",
        }),
        buildSouvenir({ id: uuid(), createdAt: "2026-11-01T10:00:00.000Z" }),
        buildSouvenir({ id: uuid(), deletedAt: "2026-11-02T10:00:00.000Z" }),
      ],
    });
    expect(events.map((e) => e.occurredOn)).toEqual(["2026-11-01", "2026-12-09"]);
  });

  it("counts completed goals on their completion day", () => {
    const goals: CompletedGoal[] = [
      { goalId: "g2", title: "B", completedOn: "2026-09-01" },
      { goalId: "g1", title: "A", completedOn: "2026-08-01" },
    ];
    const events = rule("goals_completed").countEvents({ ...emptyInputs, completedGoals: goals });
    expect(events.map((e) => e.occurredOn)).toEqual(["2026-08-01", "2026-09-01"]);
  });
});

describe("achievementId", () => {
  it("is the v5 uuid of « ruleId:threshold » in the memories namespace", async () => {
    expect(await achievementId("books_read", 10)).toBe(
      await deterministicUuid(MEMORIES_NAMESPACE, "books_read:10"),
    );
    expect(await achievementId("books_read", 10)).not.toBe(await achievementId("books_read", 25));
  });
});

describe("evaluateAchievements", () => {
  it("creates exactly one row per crossed threshold, dated the day of the N-th event", async () => {
    const books = dailyEvents("book", 10, "2026-12-05");
    const { evaluate, achievements } = setup({ events: books });

    const created = await evaluate();

    expect(created.map((row) => row.threshold)).toEqual([1, 10]);
    const first = achievements.rows.get(await achievementId("books_read", 1))!;
    expect(first).toMatchObject({
      origin: "auto",
      ruleId: "books_read",
      ruleVersion: 1,
      threshold: 1,
      title: "books_read:1",
      earnedOn: books[0]!.occurredOn,
      body: null,
      links: [{ kind: "item", id: books[0]!.sourceItemId }],
      celebratedAt: null,
      createdAt: new Date(NOW).toISOString(),
      deletedAt: null,
    });
    const tenth = achievements.rows.get(await achievementId("books_read", 10))!;
    expect(tenth.earnedOn).toBe("2026-12-05");
    expect(tenth.links).toEqual([{ kind: "item", id: books[9]!.sourceItemId }]);
    expect(achievements.rows.size).toBe(2);
  });

  it("never stamps fields of auto rows, so a row already synced (or its tombstone) wins a merge", async () => {
    const { evaluate } = setup({ events: dailyEvents("book", 1) });
    const [row] = await evaluate();
    expect(row!.fieldsUpdatedAt).toEqual({});
  });

  it("is idempotent: a rerun creates nothing and writes nothing", async () => {
    const { evaluate, achievements } = setup({ events: dailyEvents("fitness", 12) });
    expect(await evaluate()).toHaveLength(2);
    const writes = achievements.writes;
    expect(await evaluate()).toEqual([]);
    expect(achievements.writes).toBe(writes);
  });

  it("writes nothing once a change overtook it", async () => {
    const { deps, achievements } = setup({ events: dailyEvents("book", 1) });
    expect(await evaluateAchievements({ ...deps, superseded: () => true })).toEqual([]);
    expect(achievements.writes).toBe(0);
    expect(await evaluateAchievements({ ...deps, superseded: () => false })).toHaveLength(1);
  });

  it("never recreates an auto row the user deleted (the tombstone keeps its id)", async () => {
    const id = await achievementId("books_read", 1);
    const tombstone = buildAchievement({
      id,
      threshold: 1,
      title: "Premier livre lu",
      deletedAt: "2026-12-01T10:00:00.000Z",
    });
    const { evaluate, achievements } = setup({
      events: dailyEvents("book", 1),
      achievements: [tombstone],
    });
    expect(await evaluate()).toEqual([]);
    expect(achievements.rows.get(id)).toEqual(tombstone);
  });

  it("skips a row that appeared while evaluating (another tab, a sync pull)", async () => {
    const { deps, achievements } = setup({ events: dailyEvents("book", 1) });
    const id = await achievementId("books_read", 1);
    const synced = buildAchievement({ id, threshold: 1, title: "Premier livre lu" });
    const list = deps.achievements.list;
    deps.achievements.list = async (includeDeleted) => {
      const rows = await list(includeDeleted);
      achievements.rows.set(id, synced);
      return rows;
    };
    expect(await evaluateAchievements(deps)).toEqual([]);
    expect(achievements.rows.get(id)).toBe(synced);
  });

  it("never revokes: un-marking the book that earned it leaves the réalisation", async () => {
    const recapDeps = createRecapTestDeps();
    const book = updateItem(makeItem({ type: "book", status: "read", title: "L'Anomalie" }), {
      fieldsUpdatedAt: { read: "2026-12-08T10:00:00.000Z" },
    });
    await recapDeps.items.put(book, { enqueue: false });
    const { deps, achievements } = setup({ domainEvents: createDomainEventsQuery(recapDeps) });

    const [earned] = await evaluateAchievements(deps);
    expect(earned).toMatchObject({ threshold: 1, earnedOn: "2026-12-08" });
    expect(earned!.links).toEqual([{ kind: "item", id: book.id }]);

    await recapDeps.items.put(updateItem(book, { status: "reading" }), { enqueue: false });
    expect(await evaluateAchievements(deps)).toEqual([]);
    expect(achievements.rows.get(earned!.id)?.deletedAt).toBeNull();
  });

  it("counts every source over all time up to today, never a day in the future", async () => {
    const { deps, evaluate } = setup({
      events: [event("book", "1995-06-01"), event("book", "2026-12-10")],
    });
    const asked: { startDate: string; endDate: string }[] = [];
    const domainEvents = deps.domainEvents;
    deps.domainEvents = {
      list: (range, domains) => {
        asked.push(range);
        return domainEvents.list(range, domains);
      },
    };
    const created = await evaluate();
    expect(created.map((row) => row.earnedOn)).toEqual(["1995-06-01"]);
    expect(asked[0]).toMatchObject({ endDate: TODAY, timeZone: "Europe/Paris" });
    expect(asked[0]!.startDate <= "1970-01-01").toBe(true);
  });

  it("earns goal réalisations through the injected completed goals; none without it", async () => {
    const goals: CompletedGoal[] = [
      { goalId: "g1", title: "Lire 3 livres", completedOn: "2026-11-30" },
    ];
    let askedRange: { startDate: string; endDate: string } | undefined;
    const withGoals = setup({
      completedGoals: async (range) => {
        askedRange = range;
        return goals;
      },
    });
    const created = await withGoals.evaluate();
    expect(created.map((row) => [row.ruleId, row.threshold, row.earnedOn])).toEqual([
      ["goals_completed", 1, "2026-11-30"],
    ]);
    expect(askedRange?.endDate).toBe(TODAY);

    expect(await setup().evaluate()).toEqual([]);
    const failing = setup({
      events: dailyEvents("book", 1),
      completedGoals: async () => {
        throw new Error("goals unavailable");
      },
    });
    expect((await failing.evaluate()).map((row) => row.ruleId)).toEqual(["books_read"]);
  });

  it("tells films from series through the movie items", async () => {
    const { evaluate } = setup({
      events: [event("movie", "2026-12-01", { sourceItemId: "series-1" })],
      series: ["series-1"],
    });
    expect(await evaluate()).toEqual([]);
  });
});

describe("achievementsToCelebrate", () => {
  const row = (overrides: Partial<Achievement>) =>
    buildAchievement({ id: uuid(), earnedOn: TODAY, ...overrides });

  it("celebrates new rows earned in the last 7 days; backfilled older ones stay silent", () => {
    const recent = row({ threshold: 1, earnedOn: "2026-12-02" });
    const old = row({ ruleId: "movies_watched", threshold: 1, earnedOn: "2026-12-01" });
    expect(achievementsToCelebrate([recent, old], TODAY)).toEqual([recent]);
  });

  it("skips rows already celebrated elsewhere, deleted or manual", () => {
    const celebrated = row({ celebratedAt: "2026-12-09T08:00:00.000Z" });
    const deleted = row({ deletedAt: "2026-12-09T08:00:00.000Z" });
    const manual = row({ origin: "manual", ruleId: null, threshold: null });
    expect(achievementsToCelebrate([celebrated, deleted, manual], TODAY)).toEqual([]);
  });

  it("keeps one celebration per rule — the highest threshold — so a burst stays calm", () => {
    const first = row({ ruleId: "books_read", threshold: 1 });
    const tenth = row({ ruleId: "books_read", threshold: 10 });
    const souvenir = row({ ruleId: "souvenirs_added", threshold: 1, earnedOn: "2026-12-08" });
    expect(achievementsToCelebrate([first, tenth, souvenir], TODAY)).toEqual([souvenir, tenth]);
  });
});

describe("code project réalisations (020 FR-028)", () => {
  const code = (occurredOn: string, project = "p1"): RecapAchievement =>
    event("code", occurredOn, {
      sourceItemId: undefined,
      title: project,
      sourceCodeProjectId: project,
      sourceCodeProgressId: `${project}:${occurredOn}`,
    });

  /** `count` distinct days ending on `lastDay`, two projects on each. */
  const codeDays = (count: number, lastDay = TODAY): RecapAchievement[] =>
    dailyEvents("code", count, lastDay).flatMap((day) => [
      code(day.occurredOn, "p1"),
      code(day.occurredOn, "p2"),
    ]);

  it("counts live projects on the Paris day they were added", () => {
    const events = rule("code_projects_added").countEvents({
      ...emptyInputs,
      codeProjects: [
        { id: "p2", createdAt: "2026-12-04T09:00:00.000Z", deletedAt: null },
        // 23:30 in Paris on 1 December.
        { id: "p1", createdAt: "2026-12-01T22:30:00.000Z", deletedAt: null },
        { id: "p3", createdAt: "2026-11-01T09:00:00.000Z", deletedAt: "2026-11-02T09:00:00.000Z" },
      ],
    });
    expect(events.map((counted) => counted.occurredOn)).toEqual(["2026-12-01", "2026-12-04"]);
    expect(events.every((counted) => counted.link === undefined)).toBe(true);
  });

  it("counts distinct days of code: two projects on one day once, a back-dated day on its date", () => {
    const events = rule("code_progress_days").countEvents({
      ...emptyInputs,
      domainEvents: [
        code("2026-12-08", "p1"),
        code("2026-12-08", "p2"),
        code("2026-11-20", "p1"),
        event("book", "2026-11-01"),
      ],
    });
    expect(events.map((counted) => counted.occurredOn)).toEqual(["2026-11-20", "2026-12-08"]);
    expect(events.every((counted) => counted.link === undefined)).toBe(true);
  });

  it("earns « 10 jours de code » on the 10th distinct day, without a link, once", async () => {
    const { deps, achievements } = setup({ events: codeDays(12, "2026-12-08") });
    const withProjects: EvaluateAchievementsDeps = {
      ...deps,
      codeProjects: {
        listProjects: async () => [
          { id: "p1", createdAt: "2026-11-20T09:00:00.000Z", deletedAt: null },
          { id: "p2", createdAt: "2026-11-21T09:00:00.000Z", deletedAt: null },
        ],
      },
    };
    const created = await evaluateAchievements(withProjects);
    expect(created.map((row) => [row.ruleId, row.threshold, row.earnedOn, row.links])).toEqual([
      ["code_projects_added", 1, "2026-11-20", []],
      ["code_progress_days", 10, "2026-12-06", []],
    ]);
    const writes = achievements.writes;
    expect(await evaluateAchievements(withProjects)).toEqual([]);
    expect(achievements.writes).toBe(writes);
  });

  it("asks the code domain of the récap events, and earns no project réalisation without projects", async () => {
    const asked: (readonly string[] | undefined)[] = [];
    const { deps } = setup({
      domainEvents: {
        async list(_range, domains) {
          asked.push(domains);
          return [];
        },
      },
    });
    expect(await evaluateAchievements(deps)).toEqual([]);
    expect(asked[0]).toContain("code");
  });
});
