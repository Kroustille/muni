import { z } from "zod";

import { loadKgSchema, progressionModeSchema, TARGET_LIMITS } from "./exercise-target";
import { mergeLwwWire } from "./merge-lww";
import { knownFieldStamps } from "@/domain/wire-tolerance";

/** Characters of a séance's title. */
export const SESSION_TEMPLATE_TITLE_MAX = 200;

const timestamp = z.iso.datetime({ offset: true });

const templateExerciseShape = {
  exerciseId: z.string().min(1),
  /** Stable row id (019 FR-015): targets, history and suggestions follow it through reorders. */
  key: z.uuid().optional(),
  /** Read as the target's `sets`. */
  defaultSetCount: z.number().int().min(0).max(TARGET_LIMITS.setsMax).optional(),
  /** Read as the target's `reps` (a fixed target, or the bottom of a range). */
  targetReps: z.number().int().min(0).max(TARGET_LIMITS.repsMax).optional(),
  targetRepsMax: z.number().int().min(1).max(TARGET_LIMITS.repsMax).optional(),
  /** Weight (loaded), added weight (bodyweight) or assistance (assisted), in kg. */
  targetLoadKg: loadKgSchema.optional(),
  targetDurationSeconds: z.number().int().min(1).max(TARGET_LIMITS.durationMaxSeconds).optional(),
  /** Shown as information only: there is no rest timer (OQ-8). */
  restSeconds: z.number().int().min(0).max(TARGET_LIMITS.restMaxSeconds).optional(),
  loadStepKg: z.number().min(TARGET_LIMITS.stepMinKg).max(TARGET_LIMITS.stepMaxKg).optional(),
  /** Absent means `auto`. */
  progression: progressionModeSchema.optional(),
  notes: z.string().max(2000).optional(),
  /** Written by « Plus tard », cleared by « Appliquer ». */
  dismissedSuggestionKey: z.string().max(200).nullable().optional(),
};

/**
 * Loose (019 R13): the known keys are checked and a key written by a later version is kept, so
 * a rewrite by this version never drops it. A range needs its bottom, and its top above it.
 */
export const templateExerciseSchema = z
  .looseObject(templateExerciseShape)
  .refine(
    (row) =>
      row.targetRepsMax === undefined ||
      (row.targetReps !== undefined && row.targetRepsMax > row.targetReps),
    "targetRepsMax must be above targetReps",
  );

const templateExerciseKnownSchema = z.object(templateExerciseShape);

/** The keys this version reads; others ride along untouched. */
export type TemplateExercise = z.infer<typeof templateExerciseKnownSchema>;

export type FitnessSessionTemplate = {
  id: string;
  title: string;
  sortOrder: number;
  templateExercises: TemplateExercise[];
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

const templateShape = {
  id: z.uuid(),
  title: z.string().trim().min(1).max(SESSION_TEMPLATE_TITLE_MAX),
  sortOrder: z.number(),
  templateExercises: z.array(templateExerciseSchema),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

export const fitnessSessionTemplateSchema = z.strictObject(templateShape);

/** The pull-path reader: a top-level key from a later server is dropped (019 R13). */
const pulledTemplateSchema = z.object(templateShape);
const TEMPLATE_FIELDS: ReadonlySet<string> = new Set(Object.keys(templateShape));

const SNAKE: Partial<Record<keyof FitnessSessionTemplate, string>> = {
  sortOrder: "sort_order",
  templateExercises: "template_exercises",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
};

const snakeOf = (field: string): string => SNAKE[field as keyof FitnessSessionTemplate] ?? field;
const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));
const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export const fitnessSessionTemplateWireSchema = z.strictObject({
  id: templateShape.id,
  title: templateShape.title,
  sort_order: templateShape.sortOrder,
  template_exercises: templateShape.templateExercises,
  deleted_at: templateShape.deletedAt,
  fields_updated_at: templateShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});

export type FitnessSessionTemplateWire = z.infer<typeof fitnessSessionTemplateWireSchema>;

export function fitnessSessionTemplateToWire(
  template: FitnessSessionTemplate,
  serverUpdatedAt: string | null = null,
): FitnessSessionTemplateWire {
  const { fieldsUpdatedAt, ...rest } = template;
  return {
    ...(mapKeys(rest, snakeOf) as Omit<
      FitnessSessionTemplateWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

/**
 * A wire row as this version holds it: unknown top-level keys and their stamps are dropped,
 * unknown keys inside exercise rows are kept.
 */
export function wireToFitnessSessionTemplate(
  wire: FitnessSessionTemplateWire,
): FitnessSessionTemplate {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledTemplateSchema.parse({
    ...mapKeys(rest, camelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, camelOf), TEMPLATE_FIELDS),
  }) as FitnessSessionTemplate;
}

const MERGED_TEMPLATE_FIELDS = [
  "title",
  "sort_order",
  "template_exercises",
  "deleted_at",
] as const satisfies readonly (keyof FitnessSessionTemplateWire)[];

export function mergeFitnessSessionTemplate(
  local: FitnessSessionTemplateWire,
  remote: FitnessSessionTemplateWire,
): FitnessSessionTemplateWire {
  return mergeLwwWire(local, remote, MERGED_TEMPLATE_FIELDS);
}

export function validateSessionTemplate(template: FitnessSessionTemplate): string | null {
  if (template.title.trim().length === 0) return "title required";
  return null;
}
