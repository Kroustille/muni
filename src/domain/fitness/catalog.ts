import { z } from "zod";

import { normalizeText } from "@/domain/text";

export const exerciseModalitySchema = z.enum(["strength", "cardio", "mobility"]);

export const exerciseCatalogEntrySchema = z.strictObject({
  id: z.string().min(1),
  nameFr: z.string().min(1),
  nameEn: z.string().min(1),
  category: z.string().min(1),
  equipment: z.array(z.string()),
  modality: exerciseModalitySchema,
  tags: z.array(z.string()).optional(),
  /** 019 catalog v2: when absent, derived by `loadTypeOf`. */
  load: z.enum(["external", "bodyweight", "assisted", "none"]).optional(),
  /** 019 catalog v2: when absent, derived by `measureOf`. */
  measure: z.enum(["reps", "time"]).optional(),
  /** 019 catalog v2: the next exercise of a bodyweight path (pompes inclinées → pompes…). */
  harderVariantId: z.string().min(1).optional(),
});

export type ExerciseCatalogEntry = z.infer<typeof exerciseCatalogEntrySchema>;

export const exerciseCatalogDocumentSchema = z.strictObject({
  version: z.number().int().positive(),
  locale: z.literal("fr"),
  exercises: z.array(exerciseCatalogEntrySchema),
});

export type ExerciseCatalogDocument = z.infer<typeof exerciseCatalogDocumentSchema>;

export const muscleCategorySchema = z.strictObject({
  id: z.string().min(1),
  nameFr: z.string().min(1),
  sortOrder: z.number().int(),
});

export const musclesCatalogDocumentSchema = z.strictObject({
  version: z.number().int().positive(),
  muscles: z.array(muscleCategorySchema),
});

export type MusclesCatalogDocument = z.infer<typeof musclesCatalogDocumentSchema>;

export type StoredCatalogExercise = ExerciseCatalogEntry & { catalogVersion: number };

/**
 * The version of `public/fitness/exercises.catalog.json` this build ships (a unit test keeps them
 * equal). A device whose store holds it never loads the document again (019 A15).
 */
export const BUNDLED_EXERCISE_CATALOG_VERSION = 2;

export function searchCatalogExercises(
  exercises: ExerciseCatalogEntry[],
  query: string,
): ExerciseCatalogEntry[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) return exercises;
  const normalized = normalizeText(trimmed);
  return exercises.filter(
    (entry) =>
      normalizeText(entry.nameFr).includes(normalized) ||
      normalizeText(entry.nameEn).includes(normalized),
  );
}

export function filterCatalogByMuscle(
  exercises: ExerciseCatalogEntry[],
  muscleId: string | null,
): ExerciseCatalogEntry[] {
  if (muscleId === null || muscleId === "") return exercises;
  return exercises.filter((entry) => entry.category === muscleId);
}

/** Picker order: by muscle group (unknown groups last), then by name in French order. */
export function sortCatalogForPicker<E extends Pick<ExerciseCatalogEntry, "category" | "nameFr">>(
  entries: E[],
  muscles: readonly { id: string; sortOrder: number }[],
): E[] {
  const order = new Map(muscles.map((muscle) => [muscle.id, muscle.sortOrder]));
  const rank = (entry: E) => order.get(entry.category) ?? Number.MAX_SAFE_INTEGER;
  return [...entries].sort(
    (a, b) => rank(a) - rank(b) || a.nameFr.localeCompare(b.nameFr, "fr", { sensitivity: "base" }),
  );
}

export type LoadType = "external" | "bodyweight" | "assisted" | "none";
export type Measure = "reps" | "time";

type CatalogEntryLike = Pick<ExerciseCatalogEntry, "modality" | "equipment"> &
  Partial<Pick<ExerciseCatalogEntry, "load" | "measure" | "harderVariantId">>;

/**
 * What the weight of a set means (research R6): an external weight, added weight on a
 * bodyweight exercise, the assistance of a machine, or nothing (cardio, mobility). An exercise
 * missing from the catalog is treated as loaded.
 */
export function loadTypeOf(entry: CatalogEntryLike | undefined): LoadType {
  if (entry === undefined) return "external";
  if (entry.load !== undefined) return entry.load;
  if (entry.modality !== "strength") return "none";
  return entry.equipment.includes("poids du corps") ? "bodyweight" : "external";
}

/** Reps for strength, time for cardio and mobility, unless the entry says otherwise. */
export function measureOf(entry: CatalogEntryLike | undefined): Measure {
  if (entry === undefined) return "reps";
  if (entry.measure !== undefined) return entry.measure;
  return entry.modality === "strength" ? "reps" : "time";
}

/**
 * The default weight step (owner, OQ-3; research R5): barbell 2.5 kg, dumbbells 2 kg,
 * kettlebell 4 kg, machine and cable 5 kg, added weight 2.5 kg, anything else 2.5 kg.
 */
export function defaultStepKg(entry: CatalogEntryLike | undefined): number {
  if (entry === undefined) return 2.5;
  const has = (equipment: string) => entry.equipment.includes(equipment);
  if (has("barre")) return 2.5;
  if (has("haltères")) return 2;
  if (has("kettlebell")) return 4;
  if (has("machine") || has("câble")) return 5;
  return 2.5;
}

/** The catalog's harder variant, or null. */
export function harderVariantOf(entry: CatalogEntryLike | undefined): string | null {
  return entry?.harderVariantId ?? null;
}
