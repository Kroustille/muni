import { describe, expect, it } from "vitest";

import { createFitnessProgressionUseCases } from "@/application/fitness/progression";
import { createFitnessSessionTemplateUseCases } from "@/application/fitness/session-template";
import { createFitnessWorkoutUseCases } from "@/application/fitness/workout";
import { FITNESS_MUTATION_METHODS } from "@/composition/client-fitness-sync";
import type { ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessUserSettings, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import {
  catalogEntries,
  doneSet,
  fixedTemplateRow,
  loggedExercise,
  rangeTemplateRow,
  rowHistory,
  sets,
  settings,
  template,
  workoutLog,
} from "./fixtures";
import { updateStoredRow } from "../../helpers/memory-synced-store";

/** T1952: Appliquer, Plus tard, the switches and « Garder … comme objectif ? » (FR-030 to FR-034). */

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
    update: async (id: string, change: (current: T) => T | null) =>
      updateStoredRow(store, id, change),
  };
}

function setup(input: {
  templates: FitnessSessionTemplate[];
  logs?: FitnessWorkoutLog[];
  settings?: FitnessUserSettings;
}) {
  const templates = memory(input.templates);
  const workouts = memory(input.logs);
  const entries = new Map<string, ExerciseCatalogEntry>(
    Object.values(catalogEntries).map((entry) => [entry.id, entry]),
  );
  const meta = new Map<string, unknown>();
  let clock = Date.parse("2026-12-10T05:00:00.000Z");
  let ids = 0;
  const common = {
    meta: {
      get: async (key: string) => meta.get(key) as never,
      set: async (key: string, value: unknown) => {
        meta.set(key, value);
      },
    },
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    now: () => (clock += 1000),
  };
  const templateUseCases = createFitnessSessionTemplateUseCases({
    templates: templates as never,
    ...common,
  });
  const workoutUseCases = createFitnessWorkoutUseCases({
    workouts: {
      ...workouts,
      getInProgress: async () =>
        [...workouts.store.values()].find(
          (row) => row.status === "in_progress" && row.deletedAt === null,
        ),
    } as never,
    templates: templates as never,
    scheduled: memory() as never,
    skips: memory() as never,
    settings: { get: async () => undefined, upsert: async (row: unknown) => row } as never,
    catalog: {
      getVersion: async () => 2,
      getById: async (id: string) => {
        const entry = entries.get(id);
        return entry === undefined ? undefined : { ...entry, catalogVersion: 2 };
      },
    } as never,
    ...common,
    titles: { freeWorkout: "Séance libre", untitled: "Séance" },
  });
  const progression = createFitnessProgressionUseCases({
    templates: templateUseCases,
    workouts: workoutUseCases,
    settings: async () => input.settings,
    catalog: async () => [...entries.values()],
  });
  return { progression, templates, workouts, workoutUseCases };
}

const bench = rangeTemplateRow();
const pushUps = fixedTemplateRow();
const haut = template({ templateExercises: [bench, pushUps] });
const benchSuccess = () =>
  rowHistory({ templateId: haut.id, row: bench, sessions: [{ sets: sets(3, doneSet()) }] });

describe("suggestionsForTemplate", () => {
  it("gives each row its suggestion", async () => {
    const { progression } = setup({ templates: [haut], logs: benchSuccess() });
    const found = await progression.suggestionsForTemplate(haut.id);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      rowIndex: 0,
      suggestion: { kind: "load_up", to: { loadKg: 62.5, reps: 8 } },
    });
  });

  it("offers nothing when the row or the whole app has suggestions off", async () => {
    const off = template({
      id: haut.id,
      templateExercises: [{ ...bench, progression: "off" }, pushUps],
    });
    expect(
      await setup({ templates: [off], logs: benchSuccess() }).progression.suggestionsForTemplate(
        haut.id,
      ),
    ).toEqual([]);
    const globalOff = setup({
      templates: [haut],
      logs: benchSuccess(),
      settings: settings({ progressionSuggestionsEnabled: false }),
    });
    expect(await globalOff.progression.suggestionsForTemplate(haut.id)).toEqual([]);
  });

  it("offers nothing for a deleted séance", async () => {
    const deleted = { ...haut, deletedAt: "2026-12-10T05:00:00.000Z" };
    const { progression } = setup({ templates: [deleted], logs: benchSuccess() });
    expect(await progression.suggestionsForTemplate(haut.id)).toEqual([]);
  });
});

describe("applySuggestion", () => {
  it("writes the target, clears the dismissal, updates the workout in progress, and undoes", async () => {
    const dismissed = template({
      id: haut.id,
      templateExercises: [{ ...bench, dismissedSuggestionKey: "old" }, pushUps],
    });
    const { progression, templates, workouts, workoutUseCases } = setup({
      templates: [dismissed],
      logs: benchSuccess(),
    });
    const [found] = await progression.suggestionsForTemplate(haut.id);
    const live = await workoutUseCases.startWorkoutFromTemplate(dismissed);
    const before = templates.store.get(haut.id)!;

    const applied = await progression.applySuggestion(haut.id, found!.suggestion);
    const after = templates.store.get(haut.id)!;
    expect(after.templateExercises[0]).toMatchObject({
      targetLoadKg: 62.5,
      targetReps: 8,
      targetRepsMax: 12,
    });
    expect(after.templateExercises[0]).not.toHaveProperty("dismissedSuggestionKey");
    expect(after.fieldsUpdatedAt.templateExercises).not.toBe(
      before.fieldsUpdatedAt.templateExercises,
    );
    const snapshot = workouts.store.get(live.id)!.loggedExercises[0]!.target;
    expect(snapshot).toMatchObject({ loadKg: 62.5, reps: 8 });

    await progression.undoApply(applied!);
    expect(templates.store.get(haut.id)!.templateExercises[0]).toEqual(before.templateExercises[0]);
    expect(workouts.store.get(live.id)!.loggedExercises[0]!.target).toMatchObject({ loadKg: 60 });
  });

  it("leaves the workout alone when the editor applies the snapshot itself", async () => {
    const { progression, workouts, workoutUseCases } = setup({
      templates: [haut],
      logs: benchSuccess(),
    });
    const [found] = await progression.suggestionsForTemplate(haut.id);
    const live = await workoutUseCases.startWorkoutFromTemplate(haut);
    await progression.applySuggestion(haut.id, found!.suggestion, { updateWorkout: false });
    expect(workouts.store.get(live.id)!.loggedExercises[0]!.target).toMatchObject({ loadKg: 60 });
  });

  it("swaps the exercise for its harder variant", async () => {
    const incline = fixedTemplateRow({ exerciseId: "pompes-inclinees", targetReps: 24 });
    const tpl = template({ templateExercises: [incline] });
    const logs = rowHistory({
      templateId: tpl.id,
      row: incline,
      sessions: [
        { sets: sets(3, doneSet({ reps: 24, chargeKg: undefined })) },
        { sets: sets(3, doneSet({ reps: 24, chargeKg: undefined })) },
      ],
    });
    const { progression, templates } = setup({ templates: [tpl], logs });
    const [found] = await progression.suggestionsForTemplate(tpl.id);
    expect(found?.suggestion.kind).toBe("variant");
    await progression.applySuggestion(tpl.id, found!.suggestion);
    expect(templates.store.get(tpl.id)!.templateExercises[0]).toMatchObject({
      exerciseId: "pompes",
      targetReps: 8,
      key: incline.key,
    });
  });
});

describe("dismissSuggestion", () => {
  it("writes the key, and the suggestion stays hidden", async () => {
    const { progression, templates } = setup({ templates: [haut], logs: benchSuccess() });
    const [found] = await progression.suggestionsForTemplate(haut.id);
    await progression.dismissSuggestion(haut.id, found!.suggestion);
    expect(templates.store.get(haut.id)!.templateExercises[0]!.dismissedSuggestionKey).toBe(
      found!.suggestion.key,
    );
    expect(await progression.suggestionsForTemplate(haut.id)).toEqual([]);
  });
});

describe("setTargetFromWorkout", () => {
  it("keeps a free workout as a séance with targets from what was done", async () => {
    const free = workoutLog({
      title: "Séance libre",
      sessionTemplateId: null,
      loggedExercises: [
        loggedExercise({ sets: [doneSet({ reps: 12, chargeKg: 60 }), doneSet({ reps: 10 })] }),
      ],
    });
    const { progression, templates } = setup({ templates: [], logs: [free] });
    const created = await progression.setTargetFromWorkout(free.id);
    expect(templates.store.get(created!.id)!.templateExercises[0]).toMatchObject({
      exerciseId: "developpe-couche-barre",
      defaultSetCount: 2,
      targetReps: 10,
      targetLoadKg: 60,
    });
  });
});

describe("every progression write triggers a sync", () => {
  it("goes through the wrapped séance and workout writes", () => {
    expect(FITNESS_MUTATION_METHODS).toEqual(
      expect.arrayContaining(["editExerciseRows", "editLoggedExercises", "saveWorkoutAsTemplate"]),
    );
  });
});
