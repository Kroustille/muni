import { TARGET_LIMITS } from "./exercise-target";
import type { SetField } from "./set-input-layout";
import {
  loggedExerciseSchema,
  recoveryCheckInSchema,
  setRowSchema,
  type LoggedExercise,
  type RecoveryCheckIn,
  type SetRow,
} from "./workout-log";

/**
 * What a person types in a workout field, read one field at a time: a value the schema refuses
 * is never written, and every other field keeps its own value. Decimals take a comma or a point.
 */

export type SetFieldRead = { ok: true; set: SetRow } | { ok: false };

const SET_KEY: Record<SetField, keyof SetRow> = {
  reps: "reps",
  charge: "chargeKg",
  duration: "durationSeconds",
  seconds: "durationSeconds",
  rpe: "rpe",
  distanceNote: "distanceNote",
};

const WHOLE = /^\d+$/;
/** « 42 », « 42,5 », « 42. » while the decimals are being typed, « ,5 ». */
const DECIMAL = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/** « 12 » → 12; anything but digits → null. */
export function parseWhole(raw: string): number | null {
  if (!WHOLE.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

/** « 62,5 » or « 62.5 » → 62.5; anything else → null. */
export function parseDecimal(raw: string): number | null {
  if (!DECIMAL.test(raw)) return null;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function withField<K extends keyof SetRow>(set: SetRow, key: K, value: SetRow[K] | undefined) {
  const next: SetRow = { ...set };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

/** The value `raw` gives `field`, or undefined to clear it; null when the field refuses it. */
function parseSetValue(field: SetField, raw: string): SetRow[keyof SetRow] | undefined | null {
  if (field === "distanceNote") return raw.length === 0 ? undefined : raw;
  if (raw.length === 0) return undefined;
  if (field === "reps" || field === "rpe") return parseWhole(raw);
  if (field === "seconds") {
    const seconds = parseWhole(raw);
    return seconds !== null && seconds <= TARGET_LIMITS.durationMaxSeconds ? seconds : null;
  }
  const decimal = parseDecimal(raw);
  if (decimal === null || field === "charge") return decimal;
  const seconds = Math.round(decimal * 60);
  return Number.isSafeInteger(seconds) ? seconds : null;
}

/** Writes what was typed in one field of `set`, or refuses it and leaves the set as it was. */
export function readSetFieldInput(set: SetRow, field: SetField, typed: string): SetFieldRead {
  const value = parseSetValue(field, typed.trim());
  if (value === null) return { ok: false };
  const key = SET_KEY[field];
  if (value !== undefined && !setRowSchema.shape[key].safeParse(value).success) {
    return { ok: false };
  }
  return { ok: true, set: withField(set, key, value) };
}

function frenchNumber(value: number): string {
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

/** How a stored set field reads back in its input. */
export function formatSetField(set: SetRow, field: SetField): string {
  switch (field) {
    case "charge":
      return set.chargeKg === undefined ? "" : frenchNumber(set.chargeKg);
    case "duration":
      return set.durationSeconds === undefined ? "" : frenchNumber(set.durationSeconds / 60);
    case "distanceNote":
      return set.distanceNote ?? "";
    default: {
      const value = set[SET_KEY[field]];
      return value === undefined ? "" : String(value);
    }
  }
}

/**
 * Keeps each known field of a set the schema accepts, alone, and drops the others. A field this
 * version does not know (written by a later one) is kept as it is (019 R13).
 */
export function sanitizeSetRow(set: Record<string, unknown>): SetRow {
  const known: Record<string, { safeParse(value: unknown): { success: boolean } }> =
    setRowSchema.shape;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(set)) {
    if (value === undefined) continue;
    const schema = known[key];
    if (schema === undefined || schema.safeParse(value).success) clean[key] = value;
  }
  return clean as SetRow;
}

/**
 * The logged exercises with every invalid set field dropped: one bad value never blocks the
 * save of the rest of the workout. Keys this version does not know are kept.
 */
export function sanitizeLoggedExercises(exercises: LoggedExercise[]): LoggedExercise[] {
  return exercises.map((exercise) => {
    const clean: Record<string, unknown> = {
      ...exercise,
      nameFrSnapshot: exercise.nameFrSnapshot.trim() || exercise.exerciseId,
      sets: exercise.sets.map((set) => sanitizeSetRow(set as Record<string, unknown>)),
    };
    // A day note or a snapshot the schema refuses is dropped alone; the sets are still saved.
    for (const key of OPTIONAL_EXERCISE_FIELDS) {
      const value = clean[key];
      if (value !== undefined && !loggedExerciseSchema.shape[key].safeParse(value).success) {
        delete clean[key];
      }
    }
    return clean as LoggedExercise;
  });
}

const OPTIONAL_EXERCISE_FIELDS = ["templateExerciseKey", "target", "note"] as const;

export type RecoveryScoreField = "sleep" | "energy" | "soreness";

export type RecoveryRead = { ok: true; recovery: RecoveryCheckIn | null } | { ok: false };

/**
 * Writes one score (1 to 5) of a recovery check-in and keeps every other field. Emptied, the
 * score is removed (never 0); a check-in left with nothing is null.
 */
export function readRecoveryInput(
  recovery: RecoveryCheckIn | null,
  field: RecoveryScoreField,
  typed: string,
): RecoveryRead {
  const raw = typed.trim();
  const next: RecoveryCheckIn = { ...recovery };
  if (raw.length === 0) {
    delete next[field];
  } else {
    const value = parseWhole(raw);
    if (value === null || !recoveryCheckInSchema.shape[field].safeParse(value).success) {
      return { ok: false };
    }
    next[field] = value;
  }
  return { ok: true, recovery: Object.keys(next).length === 0 ? null : next };
}
