import { describe, expect, it } from "vitest";

import { createFitnessWorkoutUseCases, WORKOUT_WRITES } from "@/application/fitness/workout";
import { FITNESS_MUTATION_METHODS } from "@/composition/client-fitness-sync";
import { compareHlc } from "@/domain/clock";
import type { ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import {
  catalogEntries,
  doneSet,
  fixedTemplateRow,
  legacyTemplateRow,
  loggedExercise,
  rangeTemplateRow,
  scheduledSession,
  template,
  timedTemplateRow,
  warmupSet,
  workoutLog,
} from "./fixtures";

/** T1928: workout use cases v2 (FR-004 to FR-006, FR-016, FR-020 to FR-029, FR-065). */

function memory<T extends { id: string; deletedAt: string | null }>(rows: T[] = []) {
  const store = new Map(rows.map((row) => [row.id, row]));
  return {
    store,
    get: async (id: string) => store.get(id),
    list: async () => [...store.values()].filter((row) => row.deletedAt === null),
    upsert: async (row: T) => {
      store.set(row.id, row);
      return row;
    },
    subscribe: () => () => undefined,
    outbox: async () => [],
    clearOutbox: async () => undefined,
  };
}

function setup(
  options: {
    templates?: FitnessSessionTemplate[];
    logs?: FitnessWorkoutLog[];
    scheduled?: FitnessScheduledSession[];
    titles?: { freeWorkout: string; untitled: string };
  } = {},
) {
  const workouts = memory<FitnessWorkoutLog>(options.logs);
  const templates = memory<FitnessSessionTemplate>(options.templates);
  const scheduled = memory<FitnessScheduledSession>(options.scheduled);
  const skips = memory<FitnessSkipRecord>();
  const entries = new Map<string, ExerciseCatalogEntry>(
    Object.values(catalogEntries).map((entry) => [entry.id, entry]),
  );
  const meta = new Map<string, unknown>();
  let clock = Date.parse("2026-12-10T05:00:00.000Z");
  let ids = 0;
  const uc = createFitnessWorkoutUseCases({
    workouts: {
      ...workouts,
      getInProgress: async () =>
        [...workouts.store.values()].find(
          (row) => row.status === "in_progress" && row.deletedAt === null,
        ),
    } as never,
    templates: templates as never,
    scheduled: scheduled as never,
    skips: skips as never,
    settings: { get: async () => undefined, upsert: async (row: unknown) => row } as never,
    catalog: {
      getVersion: async () => 2,
      getById: async (id: string) => {
        const entry = entries.get(id);
        return entry === undefined ? undefined : { ...entry, catalogVersion: 2 };
      },
    } as never,
    meta: {
      get: async (key: string) => meta.get(key) as never,
      set: async (key: string, value: unknown) => {
        meta.set(key, value);
      },
    },
    idGenerator: {
      newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    },
    now: () => (clock += 1000),
    titles: options.titles ?? { freeWorkout: "Séance libre", untitled: "Séance" },
  });
  return { uc, workouts, templates, scheduled, skips };
}

const bench = rangeTemplateRow();
const pushUps = fixedTemplateRow();
const plank = timedTemplateRow();
const haut = template({ title: "Haut du corps", templateExercises: [bench, pushUps, plank] });

describe("start from a template", () => {
  it("creates one empty row per target set, the snapshot and the row key, never reps", async () => {
    const { uc } = setup({ templates: [haut] });
    const log = await uc.startWorkoutFromTemplate(haut);

    expect(log.loggedExercises.map((exercise) => exercise.sets.length)).toEqual([3, 3, 3]);
    for (const exercise of log.loggedExercises) {
      expect(exercise.sets.every((set) => Object.keys(set).length === 0)).toBe(true);
    }
    expect(log.loggedExercises[0]).toMatchObject({
      exerciseId: bench.exerciseId,
      nameFrSnapshot: catalogEntries.external.nameFr,
      templateExerciseKey: bench.key,
      target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60, restSeconds: 120 },
    });
    expect(log.loggedExercises[2]?.target).toMatchObject({ sets: 3, durationSeconds: 45 });
  });

  it("starts a legacy row (no key, no target) with one empty set and no snapshot", async () => {
    const legacy = template({
      templateExercises: [legacyTemplateRow({ defaultSetCount: 0, targetReps: undefined })],
    });
    const { uc } = setup({ templates: [legacy] });
    const log = await uc.startWorkoutFromTemplate(legacy);
    expect(log.loggedExercises[0]?.sets).toEqual([{}]);
    expect(log.loggedExercises[0]).not.toHaveProperty("target");
    expect(log.loggedExercises[0]?.templateExerciseKey ?? null).toBeNull();
  });
});

describe("set edits", () => {
  async function started() {
    const context = setup({ templates: [haut] });
    const log = await context.uc.startWorkoutFromTemplate(haut);
    return { ...context, log };
  }

  it("✓ copies the placeholders into empty fields and marks the set done; ✓ again keeps them", async () => {
    const { uc, log } = await started();
    const at = { exercise: 0, set: 0 };

    const done = await uc.toggleDone(log.id, at, { chargeKg: 60, reps: 12 });
    expect(done.loggedExercises[0]?.sets[0]).toEqual({ chargeKg: 60, reps: 12, done: true });

    const undone = await uc.toggleDone(log.id, at, { chargeKg: 50, reps: 5 });
    expect(undone.loggedExercises[0]?.sets[0]).toEqual({ chargeKg: 60, reps: 12, done: false });

    const typed = await uc.editLoggedExercises(log.id, (exercises) =>
      exercises.map((exercise, index) =>
        index === 0
          ? { ...exercise, sets: [{ reps: 10, done: false }, ...exercise.sets.slice(1)] }
          : exercise,
      ),
    );
    const again = await uc.toggleDone(typed.id, at, { chargeKg: 60, reps: 12 });
    expect(again.loggedExercises[0]?.sets[0]).toEqual({ reps: 10, chargeKg: 60, done: true });
  });

  it("adds a set, deletes one and restores it in place", async () => {
    const { uc, log } = await started();
    await uc.toggleDone(log.id, { exercise: 0, set: 1 }, { reps: 11 });
    const added = await uc.addSet(log.id, 0);
    expect(added.loggedExercises[0]?.sets).toHaveLength(4);

    const removed = await uc.deleteSet(log.id, { exercise: 0, set: 1 });
    expect((await uc.getWorkout(log.id))?.loggedExercises[0]?.sets).toHaveLength(3);
    await uc.restoreSet(log.id, removed!);
    const restored = await uc.getWorkout(log.id);
    expect(restored?.loggedExercises[0]?.sets[1]).toEqual({ reps: 11, done: true });
    expect(restored?.loggedExercises[0]?.sets).toHaveLength(4);
  });

  it("marks a set as a warm-up and back", async () => {
    const { uc, log } = await started();
    const warm = await uc.setWarmup(log.id, { exercise: 0, set: 0 }, true);
    expect(warm.loggedExercises[0]?.sets[0]).toEqual({ warmup: true });
    const back = await uc.setWarmup(log.id, { exercise: 0, set: 0 }, false);
    expect(back.loggedExercises[0]?.sets[0]).toEqual({});
  });

  it("keeps a day note, trimmed, and clears it when emptied", async () => {
    const { uc, log } = await started();
    const noted = await uc.setExerciseNote(log.id, 1, "  Mains larges ");
    expect(noted.loggedExercises[1]?.note).toBe("Mains larges");
    const cleared = await uc.setExerciseNote(log.id, 1, " ");
    expect(cleared.loggedExercises[1]).not.toHaveProperty("note");
  });

  it("stamps loggedExercises on every edit, later each time", async () => {
    const { uc, log } = await started();
    const first = await uc.addSet(log.id, 0);
    const second = await uc.addSet(log.id, 0);
    expect(
      compareHlc(second.fieldsUpdatedAt.loggedExercises!, first.fieldsUpdatedAt.loggedExercises!),
    ).toBeGreaterThan(0);
  });
});

describe("exercise edits", () => {
  it("removes an exercise and restores it at its place", async () => {
    const { uc } = setup({ templates: [haut] });
    const log = await uc.startWorkoutFromTemplate(haut);
    const removed = await uc.removeExercise(log.id, 1);
    expect((await uc.getWorkout(log.id))?.loggedExercises.map((e) => e.exerciseId)).toEqual([
      bench.exerciseId,
      plank.exerciseId,
    ]);
    await uc.restoreExercise(log.id, removed!);
    expect((await uc.getWorkout(log.id))?.loggedExercises.map((e) => e.exerciseId)).toEqual([
      bench.exerciseId,
      pushUps.exerciseId,
      plank.exerciseId,
    ]);
  });

  it("moves an exercise up and down, and does nothing past the ends", async () => {
    const { uc } = setup({ templates: [haut] });
    const log = await uc.startWorkoutFromTemplate(haut);
    const ids = async () =>
      (await uc.getWorkout(log.id))?.loggedExercises.map((exercise) => exercise.exerciseId);

    await uc.moveExercise(log.id, 2, -1);
    expect(await ids()).toEqual([bench.exerciseId, plank.exerciseId, pushUps.exerciseId]);
    await uc.moveExercise(log.id, 0, 1);
    expect(await ids()).toEqual([plank.exerciseId, bench.exerciseId, pushUps.exerciseId]);
    await uc.moveExercise(log.id, 0, -1);
    await uc.moveExercise(log.id, 2, 1);
    expect(await ids()).toEqual([plank.exerciseId, bench.exerciseId, pushUps.exerciseId]);
  });
});

describe("delete and restore a workout, whatever its status (FR-004)", () => {
  it.each(["in_progress", "completed", "abandoned"] as const)("%s", async (status) => {
    const log = workoutLog({
      status,
      completedAt: status === "in_progress" ? null : "2026-12-01T18:45:00.000Z",
    });
    const { uc, workouts } = setup({ logs: [log] });

    await uc.deleteWorkout(log.id);
    expect(workouts.store.get(log.id)?.deletedAt).not.toBeNull();
    const deleteStamp = workouts.store.get(log.id)!.fieldsUpdatedAt.deletedAt!;

    const restored = await uc.restoreWorkout(log.id);
    expect(restored).toMatchObject({ deletedAt: null, status });
    expect(compareHlc(restored!.fieldsUpdatedAt.deletedAt!, deleteStamp)).toBeGreaterThan(0);
  });

  it("lets a new séance start once the one in progress is deleted (Supprimer et commencer)", async () => {
    const { uc } = setup({ templates: [haut] });
    const first = await uc.startWorkoutFromTemplate(haut);
    await expect(uc.startFreeWorkout()).rejects.toThrow(/WORKOUT_IN_PROGRESS/);
    await uc.deleteWorkout(first.id);
    await expect(uc.startFreeWorkout()).resolves.toMatchObject({ status: "in_progress" });
  });
});

describe("edit a finished workout (FR-006)", () => {
  it("changes the title and the calendar date, each stamped", async () => {
    const log = workoutLog({ calendarDate: "2026-12-08" });
    const { uc } = setup({ logs: [log] });

    const edited = await uc.updateWorkoutDetails(log.id, {
      title: "  Haut du corps (lourd) ",
      calendarDate: "2026-12-07",
    });

    expect(edited).toMatchObject({ title: "Haut du corps (lourd)", calendarDate: "2026-12-07" });
    expect(compareHlc(edited.fieldsUpdatedAt.title!, log.fieldsUpdatedAt.title!)).toBeGreaterThan(
      0,
    );
    expect(edited.fieldsUpdatedAt.calendarDate).toBeDefined();
  });

  it("refuses a blank title or a malformed date and writes nothing", async () => {
    const log = workoutLog();
    const { uc, workouts } = setup({ logs: [log] });
    await expect(uc.updateWorkoutDetails(log.id, { title: "  " })).rejects.toThrow();
    await expect(uc.updateWorkoutDetails(log.id, { calendarDate: "8 déc." })).rejects.toThrow();
    expect(workouts.store.get(log.id)).toEqual(log);
  });
});

describe("Refaire (FR-065)", () => {
  it("starts a new workout with the same exercises, keys and targets, and no performed value", async () => {
    const source = workoutLog({
      sessionTemplateId: haut.id,
      title: "Haut du corps",
      loggedExercises: [
        loggedExercise({
          exerciseId: bench.exerciseId,
          templateExerciseKey: bench.key,
          target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
          note: "Banc cran 2",
          sets: [warmupSet(), doneSet(), doneSet(), doneSet({ reps: 11 })],
        }),
      ],
    });
    const { uc } = setup({ logs: [source], templates: [haut] });

    const redo = await uc.redoWorkout(source.id);

    expect(redo).toMatchObject({
      status: "in_progress",
      title: "Haut du corps",
      sessionTemplateId: haut.id,
      calendarDate: "2026-12-10",
      completedAt: null,
    });
    expect(redo.id).not.toBe(source.id);
    expect(redo.loggedExercises[0]).toMatchObject({
      templateExerciseKey: bench.key,
      target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
    });
    expect(redo.loggedExercises[0]).not.toHaveProperty("note");
    expect(redo.loggedExercises[0]?.sets).toEqual([{ warmup: true }, {}, {}, {}]);
  });
});

describe("Enregistrer comme séance (FR-065)", () => {
  it("creates a template whose targets come from the work sets", async () => {
    const source = workoutLog({
      title: "Séance libre",
      loggedExercises: [
        loggedExercise({
          exerciseId: catalogEntries.external.id,
          sets: [
            warmupSet({ chargeKg: 40, reps: 10 }),
            doneSet({ chargeKg: 60, reps: 12 }),
            doneSet({ chargeKg: 62.5, reps: 10 }),
            { reps: 3, chargeKg: 80, done: false },
          ],
        }),
        loggedExercise({
          exerciseId: catalogEntries.timed.id,
          sets: [
            doneSet({ chargeKg: undefined, reps: undefined, durationSeconds: 50 }),
            { durationSeconds: 40 },
          ],
        }),
        loggedExercise({ exerciseId: catalogEntries.pushUps.id, sets: [{}] }),
      ],
    });
    const { uc, templates } = setup({ logs: [source] });

    const created = await uc.saveWorkoutAsTemplate(source.id);

    expect(templates.store.get(created.id)).toEqual(created);
    expect(created.title).toBe("Séance libre");
    const [lift, timed, empty] = created.templateExercises;
    expect(lift).toMatchObject({
      exerciseId: catalogEntries.external.id,
      defaultSetCount: 2,
      targetReps: 10,
      targetLoadKg: 62.5,
    });
    expect(timed).toMatchObject({ defaultSetCount: 2, targetDurationSeconds: 40 });
    expect(timed).not.toHaveProperty("targetReps");
    expect(empty).toEqual({ exerciseId: catalogEntries.pushUps.id, key: empty!.key });
    expect(new Set(created.templateExercises.map((row) => row.key)).size).toBe(3);
    expect(created.fieldsUpdatedAt).toMatchObject({
      title: expect.any(String),
      templateExercises: expect.any(String),
      sortOrder: expect.any(String),
    });
  });
});

describe("Passer, with undo (US6, FR-063)", () => {
  it("passes a planned séance, then Annuler takes the « passé » back, stamped so it syncs", async () => {
    const upper = template();
    const planned = scheduledSession({ sessionTemplateId: upper.id });
    const { uc, skips } = setup({ templates: [upper], scheduled: [planned] });

    const record = await uc.skipScheduledSession(planned.id);
    expect(record).toMatchObject({
      scheduledSessionId: planned.id,
      calendarDate: planned.calendarDate,
      titleSnapshot: "Haut du corps",
      deletedAt: null,
    });
    expect(skips.store.get(record.id)?.deletedAt).toBeNull();

    await uc.unskipScheduledSession(record.id);
    const undone = skips.store.get(record.id);
    expect(undone?.deletedAt).not.toBeNull();
    expect(
      compareHlc(undone!.fieldsUpdatedAt.deletedAt!, record.fieldsUpdatedAt.titleSnapshot!),
    ).toBeGreaterThan(0);
    expect(await uc.listSkips()).toEqual([]);
  });

  it("names a séance whose plan lost its séance with the composition's default title", async () => {
    const gone = scheduledSession();
    const { uc } = setup({
      scheduled: [gone],
      titles: { freeWorkout: "Libre (test)", untitled: "Sans titre (test)" },
    });
    expect((await uc.skipScheduledSession(gone.id)).titleSnapshot).toBe("Sans titre (test)");
    expect((await uc.startFreeWorkout()).title).toBe("Libre (test)");
  });

  it("does nothing for an unknown « passé »", async () => {
    const { uc, skips } = setup();
    await uc.unskipScheduledSession("00000000-0000-4000-8000-00000000ffff");
    expect(skips.store.size).toBe(0);
  });
});

describe("every workout write triggers a sync", () => {
  it("lists each local write in the composition's mutation methods", () => {
    const local = WORKOUT_WRITES.filter((name) => name !== "applyRemoteWorkouts");
    expect(
      local.filter((name) => !(FITNESS_MUTATION_METHODS as readonly string[]).includes(name)),
    ).toEqual([]);
  });
});
