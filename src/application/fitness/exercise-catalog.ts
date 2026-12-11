import type { FitnessExerciseCatalogStore } from "@/application/ports/fitness-settings-repository";
import {
  BUNDLED_EXERCISE_CATALOG_VERSION,
  type ExerciseCatalogDocument,
  type ExerciseCatalogEntry,
  type StoredCatalogExercise,
} from "@/domain/fitness/catalog";
import { seedExerciseCatalogIfNeeded } from "./seed-exercise-catalog";

export type ExerciseCatalogUseCases = {
  /** Every exercise, read from the device (seeded from the bundled document when behind). */
  listExercises(): Promise<ExerciseCatalogEntry[]>;
  getExercise(id: string): Promise<ExerciseCatalogEntry | undefined>;
};

export type ExerciseCatalogDeps = {
  catalog: FitnessExerciseCatalogStore;
  /** The bundled document; loaded only when the store holds an older version. */
  loadExercises: () => Promise<ExerciseCatalogDocument>;
};

function toEntry(stored: StoredCatalogExercise): ExerciseCatalogEntry {
  const { catalogVersion, ...entry } = stored;
  void catalogVersion;
  return entry;
}

/**
 * The exercise catalog as the device holds it (019 A15): the picker and the workout read the
 * IndexedDB store, never the network. The seed runs at most once per session.
 */
export function createExerciseCatalogUseCases(deps: ExerciseCatalogDeps): ExerciseCatalogUseCases {
  let seeded: Promise<void> | null = null;

  const ensureSeeded = (): Promise<void> => {
    seeded ??= seedExerciseCatalogIfNeeded({
      catalog: deps.catalog,
      bundledVersion: BUNDLED_EXERCISE_CATALOG_VERSION,
      loadExercises: deps.loadExercises,
    }).catch(() => {
      // Offline before the first seed: what is stored is listed, and the next call tries again.
      seeded = null;
    });
    return seeded;
  };

  return {
    async listExercises() {
      await ensureSeeded();
      return (await deps.catalog.list()).map(toEntry);
    },
    async getExercise(id) {
      await ensureSeeded();
      const stored = await deps.catalog.getById(id);
      return stored === undefined ? undefined : toEntry(stored);
    },
  };
}
