import { createUuidIdGenerator } from "../adapters/browser/id-generator";
import type { MuniDb } from "../adapters/indexeddb/db";
import { createHttpFitnessRemoteStore } from "../adapters/http/fitness-remote-store";
import {
  createIndexedDbFitnessExerciseCatalogStore,
  createIndexedDbFitnessSettingsRepository,
} from "../adapters/indexeddb/fitness-settings-repository";
import { createIndexedDbFitnessSessionTemplateRepository } from "../adapters/indexeddb/fitness-session-template-repository";
import { createIndexedDbFitnessScheduledSessionRepository } from "../adapters/indexeddb/fitness-scheduled-session-repository";
import { createIndexedDbFitnessWorkoutRepository } from "../adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbFitnessSkipRepository } from "../adapters/indexeddb/fitness-skip-repository";
import {
  createFitnessSessionTemplateUseCases,
  type FitnessSessionTemplateUseCases,
} from "../application/fitness/session-template";
import {
  createFitnessScheduleUseCases,
  type FitnessScheduleUseCases,
} from "../application/fitness/schedule";
import {
  createFitnessWorkoutUseCases,
  type FitnessWorkoutUseCases,
} from "../application/fitness/workout";
import { createFitnessSyncApply } from "../application/fitness/sync-apply";
import {
  createFitnessSettingsUseCases,
  type FitnessSettingsPatch,
} from "../application/fitness/settings";
import { createFitnessSyncEngine } from "../application/sync/fitness-sync-engine";
import type { ItemRepository } from "../application/ports/item-repository";
import type { PausableSyncEngine } from "./sync-run";
import type { FitnessUserSettings } from "../domain/fitness/workout-log";
import { BUNDLED_EXERCISE_CATALOG_VERSION } from "../domain/fitness/catalog";
import {
  fetchBundledExerciseCatalog,
  seedExerciseCatalogIfNeeded,
} from "../application/fitness/seed-exercise-catalog";
import {
  createExerciseCatalogUseCases,
  type ExerciseCatalogUseCases,
} from "../application/fitness/exercise-catalog";
import {
  createFitnessProgressionUseCases,
  type FitnessProgressionUseCases,
} from "../application/fitness/progression";
import { t } from "../i18n";

export type ClientFitnessBundle = {
  fitnessEngine: PausableSyncEngine;
  sessionTemplateUseCases: FitnessSessionTemplateUseCases;
  scheduleUseCases: FitnessScheduleUseCases;
  workoutUseCases: FitnessWorkoutUseCases;
  getUserSettings(): Promise<FitnessUserSettings | undefined>;
  /** A whole row as edited: the settings that differ from the stored ones are stamped. */
  upsertUserSettings(settings: FitnessUserSettings): Promise<FitnessUserSettings>;
  /** The settings changed, each stamped so a later change wins on every device. */
  updateUserSettings(patch: FitnessSettingsPatch): Promise<FitnessUserSettings>;
  ensureCatalogSeeded(): Promise<void>;
  /** The exercise catalog as stored on the device (019 A15). */
  exerciseCatalogUseCases: ExerciseCatalogUseCases;
  /** Suggestions to progress, applied or dismissed through the séance writes (019 FR-030). */
  progressionUseCases: FitnessProgressionUseCases;
};

export const FITNESS_MUTATION_METHODS = [
  "createTemplate",
  "updateTemplate",
  "editTemplate",
  "deleteTemplate",
  "restoreTemplate",
  "planifier",
  "unplanifier",
  "startWorkoutFromTemplate",
  "startFreeWorkout",
  "completeWorkout",
  "abandonWorkout",
  "skipScheduledSession",
  "updateLoggedExercises",
  "updateRecovery",
  "deleteWorkout",
  "restoreWorkout",
  // 019 workout edits.
  "editLoggedExercises",
  "toggleDone",
  "addSet",
  "deleteSet",
  "restoreSet",
  "setWarmup",
  "setExerciseNote",
  "removeExercise",
  "restoreExercise",
  "moveExercise",
  "correctWorkout",
  "editWorkout",
  "redoWorkout",
  "saveWorkoutAsTemplate",
  // 019 séance and planning edits.
  "setExerciseTarget",
  "setExerciseNotes",
  "addExercise",
  "editExerciseRows",
  "duplicateTemplate",
  "moveTemplate",
  "restorePlanned",
  "unskipScheduledSession",
] as const;

export function wireClientFitnessSync(deps: {
  db: MuniDb;
  items: ItemRepository;
  pullLimit: number;
  onLocalWrite: () => void;
  fetch?: typeof fetch;
  baseUrl?: string;
}): ClientFitnessBundle {
  const fetchFn = deps.fetch ?? globalThis.fetch.bind(globalThis);
  const baseUrl = deps.baseUrl ?? "";
  const templates = createIndexedDbFitnessSessionTemplateRepository(deps.db);
  const scheduled = createIndexedDbFitnessScheduledSessionRepository(deps.db);
  const workouts = createIndexedDbFitnessWorkoutRepository(deps.db);
  const skips = createIndexedDbFitnessSkipRepository(deps.db);
  const settings = createIndexedDbFitnessSettingsRepository(deps.db);
  const catalog = createIndexedDbFitnessExerciseCatalogStore(deps.db, deps.items.meta);
  const remote = createHttpFitnessRemoteStore({ fetch: fetchFn, baseUrl });
  const idGenerator = createUuidIdGenerator();
  const now = () => Date.now();

  const syncApply = createFitnessSyncApply({ templates, scheduled, workouts, skips, settings });

  const baseTemplates = createFitnessSessionTemplateUseCases({
    templates,
    scheduled,
    meta: deps.items.meta,
    idGenerator,
    now,
  });

  const baseSchedule = createFitnessScheduleUseCases({
    scheduled,
    templates,
    meta: deps.items.meta,
    idGenerator,
    now,
  });

  const settingsUseCases = createFitnessSettingsUseCases({
    settings,
    meta: deps.items.meta,
    idGenerator,
    now,
  });

  const baseWorkout = createFitnessWorkoutUseCases({
    workouts,
    templates,
    scheduled,
    skips,
    settings,
    catalog,
    meta: deps.items.meta,
    idGenerator,
    now,
    titles: {
      freeWorkout: t("fitness.workout.freeTitle"),
      untitled: t("fitness.workout.defaultTitle"),
    },
  });

  const fitnessEngine = createFitnessSyncEngine({
    meta: deps.items.meta,
    remote,
    sync: syncApply,
    pullLimit: deps.pullLimit,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  const wrapWrites = <
    T extends FitnessSessionTemplateUseCases | FitnessScheduleUseCases | FitnessWorkoutUseCases,
  >(
    useCases: T,
  ): T => {
    const wrapped = { ...useCases };
    for (const key of FITNESS_MUTATION_METHODS) {
      const fn = (useCases as Record<string, unknown>)[key];
      if (typeof fn !== "function") continue;
      (wrapped as Record<string, unknown>)[key] = async (...args: unknown[]) => {
        const result = await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
        deps.onLocalWrite();
        return result;
      };
    }
    return wrapped;
  };

  const sessionTemplateUseCases = wrapWrites(baseTemplates);
  const workoutUseCases = wrapWrites(baseWorkout);
  const exerciseCatalogUseCases = createExerciseCatalogUseCases({
    catalog,
    loadExercises: fetchBundledExerciseCatalog,
  });

  return {
    fitnessEngine,
    sessionTemplateUseCases,
    scheduleUseCases: wrapWrites(baseSchedule),
    workoutUseCases,
    getUserSettings: () => settingsUseCases.getSettings(),
    upsertUserSettings: async (row) => {
      const saved = await settingsUseCases.saveSettings(row);
      deps.onLocalWrite();
      return saved;
    },
    updateUserSettings: async (patch) => {
      const saved = await settingsUseCases.updateSettings(patch);
      deps.onLocalWrite();
      return saved;
    },
    ensureCatalogSeeded: () =>
      seedExerciseCatalogIfNeeded({
        catalog,
        bundledVersion: BUNDLED_EXERCISE_CATALOG_VERSION,
        loadExercises: fetchBundledExerciseCatalog,
      }),
    exerciseCatalogUseCases,
    progressionUseCases: createFitnessProgressionUseCases({
      templates: sessionTemplateUseCases,
      workouts: workoutUseCases,
      settings: () => settingsUseCases.getSettings(),
      catalog: () => exerciseCatalogUseCases.listExercises(),
    }),
  };
}
