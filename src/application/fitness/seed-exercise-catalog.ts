import type { ExerciseCatalogDocument, MusclesCatalogDocument } from "@/domain/fitness/catalog";
import {
  exerciseCatalogDocumentSchema,
  musclesCatalogDocumentSchema,
} from "@/domain/fitness/catalog";
import type { FitnessExerciseCatalogStore } from "@/application/ports/fitness-settings-repository";

export type SeedExerciseCatalogDeps = {
  catalog: FitnessExerciseCatalogStore;
  loadExercises: () => Promise<ExerciseCatalogDocument>;
  loadMuscles?: () => Promise<MusclesCatalogDocument>;
  /** The version this build ships: when the store holds it, the document is not loaded. */
  bundledVersion?: number;
};

export async function seedExerciseCatalogIfNeeded(deps: SeedExerciseCatalogDeps): Promise<void> {
  void deps.loadMuscles;
  const currentVersion = await deps.catalog.getVersion();
  const upToDate = (version: number) => currentVersion !== undefined && currentVersion >= version;
  if (deps.bundledVersion !== undefined && upToDate(deps.bundledVersion)) return;
  const doc = exerciseCatalogDocumentSchema.parse(await deps.loadExercises());
  if (upToDate(doc.version)) return;
  await deps.catalog.upsertMany(
    doc.exercises.map((entry) => ({ ...entry, catalogVersion: doc.version })),
  );
  await deps.catalog.setVersion(doc.version);
}

export async function fetchBundledExerciseCatalog(): Promise<ExerciseCatalogDocument> {
  const response = await fetch("/fitness/exercises.catalog.json");
  if (!response.ok) throw new Error("failed to load exercise catalog");
  return exerciseCatalogDocumentSchema.parse(await response.json());
}

export async function fetchBundledMusclesCatalog(): Promise<MusclesCatalogDocument> {
  const response = await fetch("/fitness/muscles.catalog.json");
  if (!response.ok) throw new Error("failed to load muscles catalog");
  return musclesCatalogDocumentSchema.parse(await response.json());
}
