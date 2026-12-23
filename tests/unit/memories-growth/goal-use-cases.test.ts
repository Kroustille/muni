import { describe, expect, it, vi } from "vitest";

import {
  createGoalUseCases,
  GoalError,
  type GoalPatch,
  type GoalUseCases,
  type GoalUseCasesDeps,
} from "@/application/memories-growth/goal-use-cases";
import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import { compareHlc } from "@/domain/clock";
import type { Goal, GoalCheckin } from "@/domain/goal";
import type { RecapAchievement } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import { updateStoredRow } from "../../helpers/memory-synced-store";
import { buildGoal, buildGoalCheckin, buildSouvenir } from "./fixtures";

/** 2026-11-19 at 23:30 UTC is already 2026-11-20 in Europe/Paris. */
const NOW = Date.parse("2026-11-19T23:30:00Z");
const TODAY = "2026-11-20";

class MemoryStore<
  T extends { id: string; deletedAt: string | null },
> implements SyncedLocalStore<T> {
  readonly rows = new Map<string, T>();
  readonly listeners = new Set<() => void>();
  constructor(initial: T[] = []) {
    for (const row of initial) this.rows.set(row.id, row);
  }
  async get(id: string) {
    return this.rows.get(id);
  }
  async list(includeDeleted = false) {
    return [...this.rows.values()].filter((row) => includeDeleted || row.deletedAt === null);
  }
  async upsert(row: T) {
    this.rows.set(row.id, row);
    for (const listener of this.listeners) listener();
    return row;
  }
  async update(id: string, change: (current: T) => T | null) {
    return updateStoredRow(this.rows, id, change, () =>
      this.listeners.forEach((listener) => listener()),
    );
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  async outbox() {
    return [...this.rows.keys()];
  }
  async clearOutbox() {}
}

function memoryMeta() {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => data.get(key) as never,
    set: async (key: string, value: unknown) => {
      data.set(key, value);
    },
  };
}

let nextId = 0;
const idGenerator = {
  newId: () => `aaaaaaaa-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
};

function bookEvent(occurredOn: string, title = `Livre ${occurredOn}`): RecapAchievement {
  return {
    domainId: "book",
    occurredOn,
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    title,
    sourceItemId: `item-${occurredOn}`,
  };
}

function setup(
  options: {
    goals?: Goal[];
    checkins?: GoalCheckin[];
    souvenirs?: Souvenir[];
    events?: RecapAchievement[];
    overrides?: Partial<GoalUseCasesDeps>;
  } = {},
) {
  const goals = new MemoryStore(options.goals ?? []);
  const checkins = new MemoryStore(options.checkins ?? []);
  const souvenirs = new MemoryStore(options.souvenirs ?? []);
  const events = [...(options.events ?? [])];
  let clock = NOW;
  const useCases = createGoalUseCases({
    goals,
    checkins,
    souvenirs,
    domainEvents: {
      list: async (range, domains) =>
        events.filter(
          (row) =>
            row.occurredOn >= range.startDate &&
            row.occurredOn <= range.endDate &&
            (domains === undefined || domains.includes(row.domainId)),
        ),
    },
    meta: memoryMeta(),
    idGenerator,
    now: () => clock,
    ...options.overrides,
  });
  return {
    useCases,
    goals,
    checkins,
    events,
    tick: (ms = 1_000) => {
      clock += ms;
    },
  };
}

async function expectGoalError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(GoalError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("createGoal", () => {
  it("creates « Lire 3 livres ce mois-ci » over this month in Paris, every field stamped", async () => {
    const { useCases } = setup();
    expect(useCases.today()).toBe(TODAY);
    const goal = await useCases.createGoal({
      title: "  Lire 3 livres ce mois-ci ",
      periodKind: "month",
      targetKind: "domain_count",
      metric: "books",
      targetCount: 3,
    });
    expect(goal).toMatchObject({
      title: "Lire 3 livres ce mois-ci",
      periodKind: "month",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      targetKind: "domain_count",
      metric: "books",
      targetCount: 3,
      status: "active",
      reflection: null,
      reflectionPromptDismissedAt: null,
      deletedAt: null,
      createdAt: new Date(NOW).toISOString(),
    });
    expect(Object.keys(goal.fieldsUpdatedAt).sort()).toEqual(
      [
        "endDate",
        "metric",
        "periodKind",
        "reflection",
        "reflectionPromptDismissedAt",
        "startDate",
        "status",
        "targetCount",
        "targetKind",
        "title",
      ].sort(),
    );
  });

  it.each([
    ["week", "2026-11-16", "2026-11-22"],
    ["quarter", "2026-10-01", "2026-12-31"],
    ["year", "2026-01-01", "2026-12-31"],
  ] as const)("computes the %s preset around today", async (periodKind, startDate, endDate) => {
    const { useCases } = setup();
    const goal = await useCases.createGoal({
      title: "Courir",
      periodKind,
      targetKind: "checkin_count",
      targetCount: 3,
    });
    expect(goal).toMatchObject({ startDate, endDate, metric: null, targetCount: 3 });
  });

  it("keeps custom dates, and refuses reversed or over-long periods", async () => {
    const { useCases } = setup();
    const goal = await useCases.createGoal({
      title: "Apprendre à faire du pain",
      periodKind: "custom",
      startDate: "2026-11-10",
      endDate: "2027-02-28",
      targetKind: "done",
    });
    expect(goal).toMatchObject({
      startDate: "2026-11-10",
      endDate: "2027-02-28",
      targetCount: null,
    });
    await expectGoalError(
      useCases.createGoal({
        title: "x",
        periodKind: "custom",
        startDate: "2026-12-01",
        endDate: "2026-11-01",
        targetKind: "done",
      }),
      "invalid_period",
    );
    await expectGoalError(
      useCases.createGoal({ title: "x", periodKind: "custom", targetKind: "done" }),
      "invalid_period",
    );
    await expectGoalError(
      useCases.createGoal({
        title: "x",
        periodKind: "custom",
        startDate: "2026-01-01",
        endDate: "2030-01-01",
        targetKind: "done",
      }),
      "period_too_long",
    );
  });

  it("validates title, metric and target", async () => {
    const { useCases, goals } = setup();
    const base = { periodKind: "month", targetKind: "domain_count", metric: "books" } as const;
    await expectGoalError(
      useCases.createGoal({ ...base, title: "   ", targetCount: 3 }),
      "title_required",
    );
    await expectGoalError(
      useCases.createGoal({ ...base, title: "x".repeat(201), targetCount: 3 }),
      "title_too_long",
    );
    await expectGoalError(
      useCases.createGoal({ ...base, title: "Lire", metric: null, targetCount: 3 }),
      "metric_required",
    );
    await expectGoalError(
      useCases.createGoal({ ...base, title: "Lire", targetCount: 0 }),
      "target_required",
    );
    await expectGoalError(
      useCases.createGoal({ ...base, title: "Lire", targetCount: 2.5 }),
      "target_required",
    );
    await expectGoalError(
      useCases.createGoal({ ...base, title: "Lire", targetCount: 10_000 }),
      "target_too_large",
    );
    await expectGoalError(
      useCases.createGoal({ title: "Courir", periodKind: "week", targetKind: "checkin_count" }),
      "target_required",
    );
    expect(goals.rows.size).toBe(0);
  });

  it("drops a metric or count that does not apply to the target kind", async () => {
    const { useCases } = setup();
    const goal = await useCases.createGoal({
      title: "Méditer",
      periodKind: "week",
      targetKind: "done",
      metric: "books",
      targetCount: 4,
    });
    expect(goal).toMatchObject({ metric: null, targetCount: null });
  });
});

describe("editGoal", () => {
  const edit = async (useCases: GoalUseCases, id: string, patch: GoalPatch) =>
    (await useCases.editGoal(id, () => patch)).after;

  it("restamps only the changed fields", async () => {
    const { useCases, tick } = setup();
    const created = await useCases.createGoal({
      title: "Lire",
      periodKind: "month",
      targetKind: "domain_count",
      metric: "books",
      targetCount: 3,
    });
    tick();
    const updated = await edit(useCases, created.id, {
      title: "Lire 4 livres",
      targetCount: 4,
    });
    expect(updated).toMatchObject({ title: "Lire 4 livres", targetCount: 4 });
    expect(compareHlc(updated.fieldsUpdatedAt.title!, created.fieldsUpdatedAt.title!)).toBe(1);
    expect(updated.fieldsUpdatedAt.metric).toBe(created.fieldsUpdatedAt.metric);
    const same = await useCases.editGoal(created.id, () => ({ title: "Lire 4 livres" }));
    expect(same.after).toBe(same.before);
    expect(same.after).toEqual(updated);
  });

  it("gives the change the goal as it is then, and keeps what a sync wrote meanwhile", async () => {
    const goal = buildGoal();
    const { useCases, goals } = setup({ goals: [goal] });
    let runs = 0;
    const { before, after } = await useCases.editGoal(goal.id, (current) => {
      runs += 1;
      // Between the first read and the write, another device's title lands.
      if (runs === 1) goals.rows.set(goal.id, { ...goal, title: "Titre du téléphone" });
      return { targetCount: current.targetCount! + 1 };
    });
    expect(before.title).toBe("Titre du téléphone");
    expect(after).toMatchObject({ title: "Titre du téléphone", targetCount: 4 });
  });

  it("puts the exact values back when it restores", async () => {
    // A month whose week starts in the month before: computed again, it would be another one.
    const goal = buildGoal({ startDate: "2026-07-01", endDate: "2026-07-31" });
    const { useCases } = setup({ goals: [goal] });
    expect(await edit(useCases, goal.id, { periodKind: "week" })).toMatchObject({
      startDate: "2026-06-29",
      endDate: "2026-07-05",
    });
    const { periodKind, startDate, endDate } = goal;
    const back = await useCases.editGoal(goal.id, () => ({ periodKind, startDate, endDate }), {
      restoring: true,
    });
    expect(back.after).toMatchObject({ periodKind, startDate, endDate });
    await expectGoalError(
      useCases.editGoal(goal.id, () => ({ startDate: "2027-01-01" }), { restoring: true }),
      "invalid_period",
    );
  });

  it("recomputes a preset period around today, or around the old start once it is over", async () => {
    const { useCases } = setup({
      goals: [
        buildGoal({ id: "b0000000-0000-4000-8000-000000000001" }),
        buildGoal({
          id: "b0000000-0000-4000-8000-000000000002",
          periodKind: "week",
          startDate: "2026-09-07",
          endDate: "2026-09-13",
        }),
      ],
    });
    expect(
      await edit(useCases, "b0000000-0000-4000-8000-000000000001", { periodKind: "week" }),
    ).toMatchObject({ periodKind: "week", startDate: "2026-11-16", endDate: "2026-11-22" });
    expect(
      await edit(useCases, "b0000000-0000-4000-8000-000000000002", { periodKind: "month" }),
    ).toMatchObject({ periodKind: "month", startDate: "2026-09-01", endDate: "2026-09-30" });
  });

  it("switches to custom dates and between target kinds", async () => {
    const goal = buildGoal();
    const { useCases } = setup({ goals: [goal] });
    expect(
      await edit(useCases, goal.id, {
        periodKind: "custom",
        startDate: "2026-11-05",
        endDate: "2026-12-24",
      }),
    ).toMatchObject({ periodKind: "custom", startDate: "2026-11-05", endDate: "2026-12-24" });
    expect(
      await edit(useCases, goal.id, { targetKind: "checkin_count", targetCount: 5 }),
    ).toMatchObject({ targetKind: "checkin_count", metric: null, targetCount: 5 });
    await expectGoalError(
      edit(useCases, goal.id, { targetKind: "domain_count" }),
      "metric_required",
    );
    await expectGoalError(
      edit(useCases, "b0000000-0000-4000-8000-00000000dead", { title: "x" }),
      "not_found",
    );
  });
});

describe("status, deletion and reflection", () => {
  it("archives and reactivates without touching anything else", async () => {
    const goal = buildGoal();
    const { useCases } = setup({ goals: [goal] });
    const archived = await useCases.editGoal(goal.id, () => ({ status: "archived" }));
    expect(archived.after).toEqual({
      ...goal,
      status: "archived",
      fieldsUpdatedAt: { status: archived.after.fieldsUpdatedAt.status },
    });
    const active = await useCases.editGoal(goal.id, () => ({ status: "active" }));
    expect(active.after.status).toBe("active");
  });

  it("soft-deletes with undo", async () => {
    const goal = buildGoal();
    const { useCases } = setup({ goals: [goal] });
    const deleted = await useCases.deleteGoal(goal.id);
    expect(deleted.deletedAt).toBe(new Date(NOW).toISOString());
    expect(await useCases.getGoal(goal.id)).toBeUndefined();
    expect((await useCases.getGoal(goal.id, { includeDeleted: true }))?.goal.id).toBe(goal.id);
    await expectGoalError(
      useCases.editGoal(goal.id, () => ({ status: "archived" })),
      "not_found",
    );
    expect((await useCases.restoreGoal(goal.id)).deletedAt).toBeNull();
    expect(await useCases.getGoal(goal.id)).toBeDefined();
  });

  it("saves a trimmed reflection (blank clears it) and dismisses the prompt", async () => {
    const goal = buildGoal({ endDate: "2026-11-15" });
    const { useCases } = setup({ goals: [goal] });
    expect((await useCases.getGoal(goal.id))?.reflectionDue).toBe(true);
    expect(
      (await useCases.editGoal(goal.id, () => ({ reflection: "  Lire le soir m'a aidé. " }))).after
        .reflection,
    ).toBe("Lire le soir m'a aidé.");
    expect((await useCases.getGoal(goal.id))?.reflectionDue).toBe(false);
    expect(
      (await useCases.editGoal(goal.id, () => ({ reflection: "   " }))).after.reflection,
    ).toBeNull();
    await expectGoalError(
      useCases.editGoal(goal.id, () => ({ reflection: "x".repeat(5_001) })),
      "reflection_too_long",
    );
    const dismissed = await useCases.dismissReflectionPrompt(goal.id);
    expect(dismissed.reflectionPromptDismissedAt).toBe(new Date(NOW).toISOString());
    expect((await useCases.getGoal(goal.id))?.reflectionDue).toBe(false);
  });

  it("does not prompt for a reflection while the period runs", async () => {
    const goal = buildGoal();
    const { useCases } = setup({ goals: [goal] });
    expect((await useCases.getGoal(goal.id))?.reflectionDue).toBe(false);
  });
});

describe("check-ins", () => {
  const manual = buildGoal({ targetKind: "checkin_count", metric: null, targetCount: 2 });

  it("adds dated check-ins (today by default) that count toward progress", async () => {
    const { useCases } = setup({ goals: [manual] });
    const first = await useCases.addCheckin(manual.id);
    expect(first).toMatchObject({
      goalId: manual.id,
      occurredOn: TODAY,
      note: null,
      deletedAt: null,
    });
    await useCases.addCheckin(manual.id, { occurredOn: "2026-11-03", note: "  Pain complet " });
    const detail = await useCases.getGoal(manual.id);
    expect(detail?.progress).toMatchObject({ count: 2, isComplete: true, completedOn: TODAY });
    expect(detail?.checkins.map((row) => [row.occurredOn, row.note])).toEqual([
      [TODAY, null],
      ["2026-11-03", "Pain complet"],
    ]);
  });

  it("defaults to the last day of a period that is over", async () => {
    const ended = { ...manual, endDate: "2026-11-15" };
    const { useCases } = setup({ goals: [ended] });
    expect((await useCases.addCheckin(ended.id)).occurredOn).toBe("2026-11-15");
  });

  it("refuses future days, days outside the period, long notes and measured goals", async () => {
    const measured = buildGoal({ id: "b0000000-0000-4000-8000-0000000000aa" });
    const { useCases, checkins } = setup({ goals: [manual, measured] });
    await expectGoalError(
      useCases.addCheckin(manual.id, { occurredOn: "2026-11-21" }),
      "future_date",
    );
    await expectGoalError(
      useCases.addCheckin(manual.id, { occurredOn: "2026-10-31" }),
      "outside_period",
    );
    await expectGoalError(
      useCases.addCheckin(manual.id, { occurredOn: "2026-02-30" }),
      "invalid_date",
    );
    await expectGoalError(
      useCases.addCheckin(manual.id, { note: "x".repeat(1_001) }),
      "note_too_long",
    );
    await expectGoalError(useCases.addCheckin(measured.id), "checkin_not_allowed");
    await expectGoalError(useCases.addCheckin("b0000000-0000-4000-8000-00000000dead"), "not_found");
    expect(checkins.rows.size).toBe(0);
  });

  it("removes a check-in with undo", async () => {
    const checkin = buildGoalCheckin({ goalId: manual.id, occurredOn: "2026-11-05" });
    const { useCases } = setup({ goals: [manual], checkins: [checkin] });
    await useCases.deleteCheckin(checkin.id);
    expect((await useCases.getGoal(manual.id))?.checkins).toEqual([]);
    await useCases.restoreCheckin(checkin.id);
    expect((await useCases.getGoal(manual.id))?.progress.count).toBe(1);
    await expectGoalError(
      useCases.deleteCheckin("c0000000-0000-4000-8000-00000000dead"),
      "not_found",
    );
  });
});

describe("listGoals", () => {
  it("sorts goals into en cours, atteints, terminés and archivés", async () => {
    const running = buildGoal({ id: "b0000000-0000-4000-8000-000000000001", title: "En cours" });
    const reached = buildGoal({
      id: "b0000000-0000-4000-8000-000000000002",
      title: "Atteint",
      targetCount: 1,
    });
    const over = buildGoal({
      id: "b0000000-0000-4000-8000-000000000003",
      title: "Octobre",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      targetCount: 5,
    });
    const archived = buildGoal({
      id: "b0000000-0000-4000-8000-000000000004",
      title: "Rangé",
      status: "archived",
    });
    const deleted = buildGoal({
      id: "b0000000-0000-4000-8000-000000000005",
      deletedAt: "2026-11-02T10:00:00.000Z",
    });
    const upcoming = buildGoal({
      id: "b0000000-0000-4000-8000-000000000006",
      title: "Décembre",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    });
    const lastYear = buildGoal({
      id: "b0000000-0000-4000-8000-000000000007",
      title: "L'an dernier",
      startDate: "2025-01-01",
      endDate: "2025-12-31",
      targetCount: 1,
    });
    const { useCases } = setup({
      goals: [running, reached, over, archived, deleted, upcoming, lastYear],
      events: [bookEvent("2025-03-04"), bookEvent("2026-10-12"), bookEvent("2026-11-02")],
    });
    // `running` and `reached` both count the November book; only `reached` needs one.
    const overview = await useCases.listGoals();
    const titles = (entries: { goal: { id: string } }[]) =>
      entries.map((entry) => ("title" in entry.goal ? entry.goal.title : entry.goal.id));
    expect(titles(overview.active)).toEqual(["En cours", "Décembre"]);
    expect(titles(overview.completed)).toEqual(["Atteint"]);
    expect(titles(overview.ended)).toEqual(["Octobre", "L'an dernier"]);
    expect(titles(overview.archived)).toEqual(["Rangé"]);
    expect(overview.ended[0]).toMatchObject({
      phase: "ended",
      reflectionDue: true,
      progress: { count: 1, target: 5, isComplete: false },
    });
  });

  it("lists this year's reading and watch goals as annual goals", async () => {
    const { useCases } = setup({
      events: [bookEvent("2026-03-04"), bookEvent("2026-11-02")],
      overrides: {
        annualGoals: {
          listReadingGoals: async () => [
            { year: 2026, targetCount: 2 },
            { year: 2025, targetCount: 10 },
          ],
          listWatchGoals: async () => [{ year: 2026, targetCount: 12 }],
        },
      },
    });
    const overview = await useCases.listGoals();
    expect(overview.completed).toHaveLength(1);
    expect(overview.completed[0]).toMatchObject({
      source: "annual",
      goal: { id: "reading_goal:2026", href: "/books/insights" },
      progress: { count: 2, target: 2, isComplete: true, completedOn: "2026-11-02" },
    });
    expect(overview.active.map((entry) => entry.goal.id)).toEqual(["watch_goal:2026"]);
  });

  it("follows progress live: a book read this month advances the goal without any input", async () => {
    const goal = buildGoal();
    const { useCases, events } = setup({ goals: [goal] });
    expect((await useCases.listGoals()).active[0]?.progress.count).toBe(0);
    events.push(bookEvent("2026-11-20", "L'Anomalie"));
    const detail = await useCases.getGoal(goal.id);
    expect(detail?.progress.count).toBe(1);
    expect(detail?.progress.countedEvents[0]).toMatchObject({
      kind: "domain",
      achievement: { title: "L'Anomalie" },
    });
  });
});

describe("listCompleted (Fil de vie)", () => {
  it("returns stored goals (archived included) whose target was reached in the range", async () => {
    const november = buildGoal({ id: "b0000000-0000-4000-8000-000000000001", targetCount: 1 });
    const octoberArchived = buildGoal({
      id: "b0000000-0000-4000-8000-000000000002",
      title: "Octobre",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      targetCount: 1,
      status: "archived",
    });
    const notReached = buildGoal({ id: "b0000000-0000-4000-8000-000000000003", targetCount: 9 });
    const deleted = buildGoal({
      id: "b0000000-0000-4000-8000-000000000004",
      targetCount: 1,
      deletedAt: "2026-11-03T10:00:00.000Z",
    });
    const { useCases } = setup({
      goals: [november, octoberArchived, notReached, deleted],
      events: [bookEvent("2026-10-12"), bookEvent("2026-11-02")],
    });
    expect(await useCases.listCompleted({ startDate: "0001-01-01", endDate: TODAY })).toEqual([
      { goalId: octoberArchived.id, title: "Octobre", completedOn: "2026-10-12" },
      { goalId: november.id, title: november.title, completedOn: "2026-11-02" },
    ]);
    expect(
      await useCases.listCompleted({ startDate: "2026-11-01", endDate: "2026-11-30" }),
    ).toEqual([{ goalId: november.id, title: november.title, completedOn: "2026-11-02" }]);
  });

  it("does not read again the events and souvenirs it is given (027)", async () => {
    const books = buildGoal({ id: "b0000000-0000-4000-8000-000000000001", targetCount: 2 });
    const moments = buildGoal({
      id: "b0000000-0000-4000-8000-000000000002",
      title: "Un souvenir",
      metric: "souvenirs",
      targetCount: 1,
    });
    const souvenir = buildSouvenir({ occurredOn: "2026-11-05" });
    // An event outside the goal's period, another domain's, and one after today count for nothing.
    const events = [
      bookEvent("2026-10-30"),
      bookEvent("2026-11-02"),
      { ...bookEvent("2026-11-03"), domainId: "movie" as const },
      bookEvent("2026-11-09"),
      bookEvent("2026-11-21"),
    ];
    const range = { startDate: "0001-01-01", endDate: TODAY };
    const goals = [books, moments];
    const expected = await setup({ goals, events, souvenirs: [souvenir] }).useCases.listCompleted(
      range,
    );
    expect(expected.map((goal) => goal.completedOn)).toEqual(["2026-11-05", "2026-11-09"]);

    const list = vi.fn(async () => []);
    const { useCases } = setup({
      goals,
      overrides: { domainEvents: { list }, souvenirs: { list, subscribe: () => () => {} } },
    });
    expect(
      await useCases.listCompleted(range, { domainEvents: events, souvenirs: [souvenir] }),
    ).toEqual(expected);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("subscribe", () => {
  it("fires on goal, check-in, souvenir and extra source changes", async () => {
    const extra = new Set<() => void>();
    const { useCases, goals, checkins } = setup({
      overrides: {
        subscriptions: [
          (listener) => {
            extra.add(listener);
            return () => extra.delete(listener);
          },
        ],
      },
    });
    const listener = vi.fn();
    const unsubscribe = useCases.subscribe(listener);
    await goals.upsert(buildGoal());
    await checkins.upsert(buildGoalCheckin());
    for (const fire of extra) fire();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    await goals.upsert(buildGoal());
    expect(listener).toHaveBeenCalledTimes(3);
    expect(extra.size).toBe(0);
  });

  it("counts souvenirs added for a souvenirs goal", async () => {
    const goal = buildGoal({ metric: "souvenirs", targetCount: 1 });
    const { useCases } = setup({
      goals: [goal],
      souvenirs: [buildSouvenir({ occurredOn: "2026-11-08" })],
    });
    expect((await useCases.getGoal(goal.id))?.progress).toMatchObject({
      count: 1,
      isComplete: true,
      completedOn: "2026-11-08",
    });
  });
});
