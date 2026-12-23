import { describe, expect, it } from "vitest";

import { createFitnessScheduleUseCases } from "@/application/fitness/schedule";
import {
  createFitnessSessionTemplateUseCases,
  TEMPLATE_WRITES,
} from "@/application/fitness/session-template";
import { FITNESS_MUTATION_METHODS } from "@/composition/client-fitness-sync";
import { compareHlc } from "@/domain/clock";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import {
  fixedTemplateRow,
  legacyTemplateRow,
  rangeTemplateRow,
  STAMP,
  template,
  timedTemplateRow,
  uuid,
} from "./fixtures";
import { updateStoredRow } from "../../helpers/memory-synced-store";

/** T1930: séance and planning use cases v2 (FR-001 to FR-003, FR-011 to FR-015). */

function memory<T extends { id: string; deletedAt: string | null }>(rows: T[] = []) {
  const store = new Map(rows.map((row) => [row.id, row]));
  return {
    store,
    get: async (id: string) => store.get(id),
    list: async () => [...store.values()].filter((row) => row.deletedAt === null),
    listAll: async () => [...store.values()],
    listForDate: async (date: string) =>
      [...store.values()].filter(
        (row) =>
          row.deletedAt === null &&
          (row as unknown as { calendarDate: string }).calendarDate === date,
      ),
    upsert: async (row: T) => {
      store.set(row.id, row);
      return row;
    },
    update: async (id: string, change: (current: T) => T | null) =>
      updateStoredRow(store, id, change),
    subscribe: () => () => undefined,
    outbox: async () => [],
    clearOutbox: async () => undefined,
  };
}

function planned(templateId: string, calendarDate: string): FitnessScheduledSession {
  return {
    id: uuid(),
    calendarDate,
    sessionTemplateId: templateId,
    sortOrder: 0,
    titleSnapshot: null,
    templateExercisesSnapshot: null,
    deletedAt: null,
    fieldsUpdatedAt: { calendarDate: STAMP },
  };
}

function setup(
  options: { templates?: FitnessSessionTemplate[]; scheduled?: FitnessScheduledSession[] } = {},
) {
  const templates = memory(options.templates);
  const scheduled = memory(options.scheduled);
  const meta = new Map<string, unknown>();
  // 2026-12-10 in UTC, in Paris and in the suite's far-east zone (UTC+13).
  let clock = Date.parse("2026-12-10T05:00:00.000Z");
  let ids = 0;
  const deps = {
    templates: templates as never,
    scheduled: scheduled as never,
    meta: {
      get: async (key: string) => meta.get(key) as never,
      set: async (key: string, value: unknown) => {
        meta.set(key, value);
      },
    },
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    now: () => (clock += 1000),
  };
  return {
    uc: createFitnessSessionTemplateUseCases(deps),
    schedule: createFitnessScheduleUseCases(deps),
    templates,
    scheduled,
  };
}

describe("setExerciseTarget", () => {
  it("writes the target with the 008 names, stamps the rows and keeps the other keys", async () => {
    const row = { ...fixedTemplateRow(), notes: "Mains larges", laterKey: 1 };
    const tpl = template({ templateExercises: [row] });
    const { uc, templates } = setup({ templates: [tpl] });

    const result = await uc.setExerciseTarget(tpl.id, 0, {
      sets: 4,
      reps: 8,
      repsMax: 12,
      loadKg: 10,
      restSeconds: 90,
    });

    expect(result.ok).toBe(true);
    const stored = templates.store.get(tpl.id)!;
    expect(stored.templateExercises[0]).toEqual({
      exerciseId: row.exerciseId,
      key: row.key,
      notes: "Mains larges",
      laterKey: 1,
      defaultSetCount: 4,
      targetReps: 8,
      targetRepsMax: 12,
      targetLoadKg: 10,
      restSeconds: 90,
    });
    expect(
      compareHlc(stored.fieldsUpdatedAt.templateExercises!, tpl.fieldsUpdatedAt.templateExercises!),
    ).toBeGreaterThan(0);
  });

  it.each([
    ["a range 12–8", { reps: 12, repsMax: 8 }, "range"],
    ["21 sets", { sets: 21 }, "sets"],
    ["a weight with three decimals", { loadKg: 60.125 }, "load"],
    ["a rest of 16 minutes", { restSeconds: 960 }, "rest"],
  ] as const)("refuses %s and writes nothing", async (_label, target, issue) => {
    const tpl = template();
    const { uc, templates } = setup({ templates: [tpl] });
    const result = await uc.setExerciseTarget(tpl.id, 0, target);
    expect(result).toEqual({ ok: false, issues: [issue] });
    expect(templates.store.get(tpl.id)).toEqual(tpl);
  });

  it("gives every keyless row a key on the first edit (FR-015)", async () => {
    const tpl = template({ templateExercises: [legacyTemplateRow(), legacyTemplateRow()] });
    const { uc, templates } = setup({ templates: [tpl] });
    await uc.setExerciseTarget(tpl.id, 1, { sets: 3, reps: 12 });
    const keys = templates.store.get(tpl.id)!.templateExercises.map((row) => row.key);
    expect(keys.every((key) => typeof key === "string")).toBe(true);
    expect(new Set(keys).size).toBe(2);
  });
});

describe("rows of a séance", () => {
  it("adds an exercise with a key, moves it and removes it with undo", async () => {
    const tpl = template({ templateExercises: [rangeTemplateRow(), fixedTemplateRow()] });
    const { uc, templates } = setup({ templates: [tpl] });
    const ids = () => templates.store.get(tpl.id)!.templateExercises.map((row) => row.exerciseId);

    await uc.addExercise(tpl.id, "planche");
    const added = templates.store.get(tpl.id)!.templateExercises[2]!;
    expect(added).toEqual({ exerciseId: "planche", key: expect.any(String) });

    await uc.moveExercise(tpl.id, 2, -1);
    expect(ids()).toEqual(["developpe-couche-barre", "planche", "pompes"]);
    await uc.moveExercise(tpl.id, 0, -1);
    expect(ids()).toEqual(["developpe-couche-barre", "planche", "pompes"]);

    const removed = await uc.removeExercise(tpl.id, 1);
    expect(ids()).toEqual(["developpe-couche-barre", "pompes"]);
    await uc.restoreExercise(tpl.id, removed!);
    expect(ids()).toEqual(["developpe-couche-barre", "planche", "pompes"]);
  });

  it("keeps the row note, trimmed and at most 500 characters", async () => {
    const tpl = template();
    const { uc, templates } = setup({ templates: [tpl] });
    await uc.setExerciseNotes(tpl.id, 0, `  ${"a".repeat(600)} `);
    expect(templates.store.get(tpl.id)!.templateExercises[0]!.notes).toHaveLength(500);
    await uc.setExerciseNotes(tpl.id, 0, "  ");
    expect(templates.store.get(tpl.id)!.templateExercises[0]).not.toHaveProperty("notes");
  });
});

describe("editExerciseRows", () => {
  it("edits the rows in one stamped write, legacy rows getting their key first", async () => {
    const tpl = template({ templateExercises: [legacyTemplateRow()] });
    const { uc, templates } = setup({ templates: [tpl] });
    await uc.editExerciseRows(tpl.id, (rows) =>
      rows.map((row) => ({ ...row, exerciseId: "pompes-declivees" })),
    );
    const stored = templates.store.get(tpl.id)!;
    expect(stored.templateExercises[0]).toMatchObject({
      exerciseId: "pompes-declivees",
      key: expect.any(String),
    });
    expect(stored.fieldsUpdatedAt.templateExercises).not.toBe(
      tpl.fieldsUpdatedAt.templateExercises,
    );
  });
});

describe("duplicateTemplate", () => {
  it("copies the rows with new keys and a « (copie) » title, at the end of the list", async () => {
    const tpl = template({ title: "Haut du corps", sortOrder: 0 });
    const other = template({ title: "Bas du corps", sortOrder: 1 });
    const { uc } = setup({ templates: [tpl, other] });

    const copy = await uc.duplicateTemplate(tpl.id, (title) => `${title} (copie)`);

    expect(copy.id).not.toBe(tpl.id);
    expect(copy.title).toBe("Haut du corps (copie)");
    expect(copy.sortOrder).toBe(2);
    expect(copy.templateExercises.map((row) => row.exerciseId)).toEqual(
      tpl.templateExercises.map((row) => row.exerciseId),
    );
    const before = new Set(tpl.templateExercises.map((row) => row.key));
    expect(copy.templateExercises.every((row) => row.key && !before.has(row.key))).toBe(true);
    expect(copy.templateExercises[0]).toMatchObject({ targetReps: 8, targetRepsMax: 12 });
    expect(copy.templateExercises.every((row) => row.dismissedSuggestionKey === undefined)).toBe(
      true,
    );
  });
});

describe("moveTemplate", () => {
  it("swaps a séance with its neighbour and stamps only the two that moved", async () => {
    const a = template({ title: "A", sortOrder: 0 });
    const b = template({ title: "B", sortOrder: 1 });
    const c = template({ title: "C", sortOrder: 2 });
    const { uc, templates } = setup({ templates: [a, b, c] });

    await uc.moveTemplate(c.id, -1);

    const order = [...templates.store.values()]
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map((t) => t.title);
    expect(order).toEqual(["A", "C", "B"]);
    expect(templates.store.get(a.id)).toEqual(a);
    await uc.moveTemplate(a.id, -1);
    expect(templates.store.get(a.id)).toEqual(a);
  });
});

describe("delete a séance (FR-001, FR-002)", () => {
  it("also removes its planned séances from today on, and Annuler brings both back", async () => {
    const tpl = template();
    const yesterday = planned(tpl.id, "2026-12-09");
    const today = planned(tpl.id, "2026-12-10");
    const nextWeek = planned(tpl.id, "2026-12-17");
    const otherTemplate = planned(uuid(), "2026-12-11");
    const { uc, templates, scheduled } = setup({
      templates: [tpl],
      scheduled: [yesterday, today, nextWeek, otherTemplate],
    });

    const deleted = await uc.deleteTemplate(tpl.id);

    expect(templates.store.get(tpl.id)!.deletedAt).not.toBeNull();
    expect(deleted.plannedIds.sort()).toEqual([today.id, nextWeek.id].sort());
    expect(scheduled.store.get(today.id)!.deletedAt).not.toBeNull();
    expect(scheduled.store.get(nextWeek.id)!.deletedAt).not.toBeNull();
    expect(scheduled.store.get(yesterday.id)!.deletedAt).toBeNull();
    expect(scheduled.store.get(otherTemplate.id)!.deletedAt).toBeNull();

    await uc.restoreTemplate(tpl.id, { plannedIds: deleted.plannedIds });

    expect(templates.store.get(tpl.id)!.deletedAt).toBeNull();
    expect(scheduled.store.get(today.id)!.deletedAt).toBeNull();
    expect(scheduled.store.get(nextWeek.id)!.deletedAt).toBeNull();
    expect(scheduled.store.get(today.id)!.fieldsUpdatedAt.deletedAt).toBeDefined();
  });
});

describe("« Restaurer » on a séance deleted elsewhere (028)", () => {
  it("brings back what was deleted with it, and nothing removed before", async () => {
    const tpl = template();
    const before = planned(tpl.id, "2026-12-11");
    const nextWeek = planned(tpl.id, "2026-12-17");
    const { uc, schedule, scheduled } = setup({ templates: [tpl], scheduled: [before, nextWeek] });
    await schedule.unplanifier(before.id);
    await uc.deleteTemplate(tpl.id);
    expect(scheduled.store.get(nextWeek.id)!.deletedAt).not.toBeNull();
    await uc.restoreTemplate(tpl.id);
    expect(scheduled.store.get(nextWeek.id)!.deletedAt).toBeNull();
    expect(scheduled.store.get(before.id)!.deletedAt).not.toBeNull();
  });
});

describe("restorePlanned (FR-003)", () => {
  it("brings back a planned séance removed from the planning, stamped later", async () => {
    const tpl = template({ templateExercises: [timedTemplateRow()] });
    const row = planned(tpl.id, "2026-12-12");
    const { schedule, scheduled } = setup({ templates: [tpl], scheduled: [row] });

    await schedule.unplanifier(row.id);
    const removedStamp = scheduled.store.get(row.id)!.fieldsUpdatedAt.deletedAt!;
    const restored = await schedule.restorePlanned(row.id);

    expect(restored?.deletedAt).toBeNull();
    expect(compareHlc(restored!.fieldsUpdatedAt.deletedAt!, removedStamp)).toBeGreaterThan(0);
  });
});

describe("writes run one after the other", () => {
  it("keeps two edits fired together", async () => {
    const tpl = template();
    const { uc, templates } = setup({ templates: [tpl] });
    await Promise.all([
      uc.setExerciseTarget(tpl.id, 0, { sets: 5, reps: 5 }),
      uc.setExerciseNotes(tpl.id, 1, "Lent"),
      uc.moveTemplate(tpl.id, 1),
    ]);
    const rows = templates.store.get(tpl.id)!.templateExercises;
    expect(rows[0]).toMatchObject({ defaultSetCount: 5, targetReps: 5 });
    expect(rows[1]).toMatchObject({ notes: "Lent" });
  });
});

describe("every séance and planning write triggers a sync", () => {
  it("lists each one in the composition's mutation methods", () => {
    const writes: readonly string[] = [
      ...TEMPLATE_WRITES,
      "planifier",
      "unplanifier",
      "restorePlanned",
    ];
    const known = FITNESS_MUTATION_METHODS as readonly string[];
    expect(writes.filter((name) => !known.includes(name))).toEqual([]);
  });
});
