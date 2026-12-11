import { z } from "zod";

/**
 * 019 targets (data-model § TemplateExercise v2, FR-011). A template row keeps the 008 names
 * (`defaultSetCount`, `targetReps`) so older clients still read sets and reps; the domain reads
 * the row through `ExerciseTarget`, which is also the snapshot a logged exercise keeps.
 */
export type ExerciseTarget = {
  sets?: number;
  reps?: number;
  repsMax?: number;
  loadKg?: number;
  durationSeconds?: number;
  restSeconds?: number;
  loadStepKg?: number;
  progression?: "auto" | "off";
};

export const TARGET_LIMITS = {
  setsMax: 20,
  repsMax: 100,
  loadMaxKg: 1000,
  durationMaxSeconds: 3600,
  restMaxSeconds: 900,
  stepMinKg: 0.25,
  stepMaxKg: 50,
  noteMax: 500,
} as const;

/** At most two decimals (« 62,5 », « 1,25 »), read with a float tolerance. */
export function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

export const loadKgSchema = z
  .number()
  .min(0)
  .max(TARGET_LIMITS.loadMaxKg)
  .refine(hasAtMostTwoDecimals, "at most two decimals");

export const progressionModeSchema = z.enum(["auto", "off"]);

/** A range needs its bottom, and its top above it. */
function rangeHolds(reps: number | undefined, repsMax: number | undefined): boolean {
  if (repsMax === undefined) return true;
  return reps !== undefined && repsMax > reps;
}

const targetShape = {
  sets: z.number().int().min(0).max(TARGET_LIMITS.setsMax).optional(),
  reps: z.number().int().min(0).max(TARGET_LIMITS.repsMax).optional(),
  repsMax: z.number().int().min(1).max(TARGET_LIMITS.repsMax).optional(),
  loadKg: loadKgSchema.optional(),
  durationSeconds: z.number().int().min(1).max(TARGET_LIMITS.durationMaxSeconds).optional(),
  restSeconds: z.number().int().min(0).max(TARGET_LIMITS.restMaxSeconds).optional(),
  loadStepKg: z.number().min(TARGET_LIMITS.stepMinKg).max(TARGET_LIMITS.stepMaxKg).optional(),
  progression: progressionModeSchema.optional(),
};

/** The snapshot of a logged exercise: the template bounds, loose like every nested object. */
export const exerciseTargetSchema = z
  .looseObject(targetShape)
  .refine((target) => rangeHolds(target.reps, target.repsMax), "repsMax must be above reps");

/** Template row field ↔ target field. */
export const TARGET_ROW_FIELDS = {
  sets: "defaultSetCount",
  reps: "targetReps",
  repsMax: "targetRepsMax",
  loadKg: "targetLoadKg",
  durationSeconds: "targetDurationSeconds",
  restSeconds: "restSeconds",
  loadStepKg: "loadStepKg",
  progression: "progression",
} as const satisfies Record<keyof ExerciseTarget, string>;

type TargetKey = keyof typeof TARGET_ROW_FIELDS;
const TARGET_KEYS = Object.keys(TARGET_ROW_FIELDS) as TargetKey[];

/** The target fields of a template row, by their 019 names. */
export type TemplateTargetFields = {
  defaultSetCount?: number;
  targetReps?: number;
  targetRepsMax?: number;
  targetLoadKg?: number;
  targetDurationSeconds?: number;
  restSeconds?: number;
  loadStepKg?: number;
  progression?: "auto" | "off";
};

/** The target a template row holds. A 008 set count of 0 means no target. */
export function targetOfRow<R extends TemplateTargetFields>(row: R): ExerciseTarget {
  const target: Record<string, unknown> = {};
  for (const key of TARGET_KEYS) {
    const value = row[TARGET_ROW_FIELDS[key]];
    if (value !== undefined) target[key] = value;
  }
  if (target.sets === 0) delete target.sets;
  return target as ExerciseTarget;
}

/** `row` with its target fields replaced by `target`; every other key is kept. */
export function rowWithTarget<R extends object>(row: R, target: ExerciseTarget): R {
  const next = { ...row } as Record<string, unknown>;
  for (const key of TARGET_KEYS) {
    const field = TARGET_ROW_FIELDS[key];
    const value = target[key];
    if (value === undefined) delete next[field];
    else next[field] = value;
  }
  return next as R;
}

/** Same values in every target field; « auto » progression is the default, like none. */
export function sameTarget(a: ExerciseTarget, b: ExerciseTarget): boolean {
  const field = (target: ExerciseTarget, key: TargetKey) =>
    key === "progression" && target.progression === "auto" ? undefined : target[key];
  return TARGET_KEYS.every((key) => field(a, key) === field(b, key));
}

/** A target to aim at: a number of sets, reps or a duration (a rest alone is not one). */
export function hasTarget(target: ExerciseTarget): boolean {
  return (
    (target.sets !== undefined && target.sets > 0) ||
    target.reps !== undefined ||
    target.durationSeconds !== undefined
  );
}

export type TargetIssue = "sets" | "reps" | "range" | "load" | "duration" | "rest" | "step";

const isWhole = (value: number) => Number.isInteger(value);

/** What the target sheet says is wrong, field by field (FR-011, FR-017). */
export function targetIssues(target: ExerciseTarget): TargetIssue[] {
  const issues: TargetIssue[] = [];
  const { sets, reps, repsMax, loadKg, durationSeconds, restSeconds, loadStepKg } = target;
  if (sets !== undefined && (!isWhole(sets) || sets < 1 || sets > TARGET_LIMITS.setsMax)) {
    issues.push("sets");
  }
  if (reps !== undefined && (!isWhole(reps) || reps < 1 || reps > TARGET_LIMITS.repsMax)) {
    issues.push("reps");
  }
  if (
    repsMax !== undefined &&
    (!isWhole(repsMax) || repsMax > TARGET_LIMITS.repsMax || !rangeHolds(reps, repsMax))
  ) {
    issues.push("range");
  }
  if (
    loadKg !== undefined &&
    (loadKg < 0 || loadKg > TARGET_LIMITS.loadMaxKg || !hasAtMostTwoDecimals(loadKg))
  ) {
    issues.push("load");
  }
  if (
    durationSeconds !== undefined &&
    (!isWhole(durationSeconds) ||
      durationSeconds < 1 ||
      durationSeconds > TARGET_LIMITS.durationMaxSeconds)
  ) {
    issues.push("duration");
  }
  if (
    restSeconds !== undefined &&
    (!isWhole(restSeconds) || restSeconds < 0 || restSeconds > TARGET_LIMITS.restMaxSeconds)
  ) {
    issues.push("rest");
  }
  if (
    loadStepKg !== undefined &&
    (loadStepKg < TARGET_LIMITS.stepMinKg || loadStepKg > TARGET_LIMITS.stepMaxKg)
  ) {
    issues.push("step");
  }
  return issues;
}

/** Rows that lack a stable key get one (FR-015); the same array when none is missing. */
export function ensureRowKeys<R extends { key?: string }>(rows: R[], newKey: () => string): R[] {
  if (rows.every((row) => row.key !== undefined)) return rows;
  return rows.map((row) => (row.key === undefined ? { ...row, key: newKey() } : row));
}

/** Loads are stored with at most two decimals (contract progression-rules § Rounding). */
export function roundLoad(value: number): number {
  return Math.round(value * 100) / 100;
}
