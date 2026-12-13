import { z } from "zod";

import { exerciseTargetSchema, TARGET_LIMITS, type ExerciseTarget } from "./exercise-target";
import { mergeLwwWire } from "./merge-lww";
import { knownFieldStamps } from "@/domain/wire-tolerance";

const timestamp = z.iso.datetime({ offset: true });
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const workoutStatusSchema = z.enum(["in_progress", "completed", "abandoned"]);
export type WorkoutStatus = z.infer<typeof workoutStatusSchema>;

const setRowShape = {
  reps: z.number().int().min(0).optional(),
  chargeKg: z.number().min(0).optional(),
  durationSeconds: z.number().int().min(0).optional(),
  distanceNote: z.string().max(500).optional(),
  rpe: z.number().int().min(1).max(10).optional(),
  /** 019: validated (✓). Absent on legacy sets: see `isPerformedSet`. */
  done: z.boolean().optional(),
  /** 019: a warm-up never counts toward targets, records, suggestions or volume. */
  warmup: z.boolean().optional(),
};

/**
 * Loose (019 R13): the known keys are checked and a key written by a later version is kept, so
 * a rewrite by this version never drops it.
 */
export const setRowSchema = z.looseObject(setRowShape);

const setRowKnownSchema = z.object(setRowShape);

/** The keys this version reads; others ride along untouched. */
export type SetRow = z.infer<typeof setRowKnownSchema>;

const loggedExerciseShape = {
  exerciseId: z.string().min(1),
  nameFrSnapshot: z.string().min(1),
  sets: z.array(setRowSchema),
  /** 019: the template row this exercise came from (none for free workouts and legacy logs). */
  templateExerciseKey: z.uuid().nullable().optional(),
  /** 019: the target as it stood when the séance started (FR-016). */
  target: exerciseTargetSchema.optional(),
  /** 019: the day's note (FR-029). */
  note: z.string().max(TARGET_LIMITS.noteMax).optional(),
};

/** Loose, like its sets (019 R13). */
export const loggedExerciseSchema = z.looseObject(loggedExerciseShape);

/** The keys this version reads; others ride along untouched. */
export type LoggedExercise = {
  exerciseId: string;
  nameFrSnapshot: string;
  sets: SetRow[];
  templateExerciseKey?: string | null;
  target?: ExerciseTarget;
  note?: string;
};

/**
 * A set that was performed: validated (✓), or, for a legacy set with no `done` flag, one that
 * holds reps, a weight or a duration (data-model § SetRow v2).
 */
export function isPerformedSet(set: SetRow): boolean {
  if (set.done !== undefined) return set.done;
  return set.reps !== undefined || set.chargeKg !== undefined || set.durationSeconds !== undefined;
}

/** A performed set that is not a warm-up. */
export function isWorkSet(set: SetRow): boolean {
  return isPerformedSet(set) && set.warmup !== true;
}

/** The work sets of an exercise, in order. */
export function workSets(exercise: Pick<LoggedExercise, "sets">): SetRow[] {
  return exercise.sets.filter(isWorkSet);
}

export const recoveryCheckInSchema = z.strictObject({
  sleep: z.number().int().min(1).max(5).optional(),
  energy: z.number().int().min(1).max(5).optional(),
  soreness: z.number().int().min(1).max(5).optional(),
  note: z.string().max(2000).optional(),
});

export type RecoveryCheckIn = z.infer<typeof recoveryCheckInSchema>;

export type FitnessWorkoutLog = {
  id: string;
  status: WorkoutStatus;
  calendarDate: string;
  sessionTemplateId: string | null;
  scheduledSessionId: string | null;
  title: string;
  startedAt: string;
  completedAt: string | null;
  catalogVersion: number;
  loggedExercises: LoggedExercise[];
  recovery: RecoveryCheckIn | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

const workoutShape = {
  id: z.uuid(),
  status: workoutStatusSchema,
  calendarDate: calendarDate,
  sessionTemplateId: z.string().uuid().nullable(),
  scheduledSessionId: z.string().uuid().nullable(),
  title: z.string().trim().min(1).max(200),
  startedAt: timestamp,
  completedAt: timestamp.nullable(),
  catalogVersion: z.number().int().positive(),
  loggedExercises: z.array(loggedExerciseSchema),
  recovery: recoveryCheckInSchema.nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

export const fitnessWorkoutLogSchema = z.strictObject(workoutShape);

/** The pull-path reader: a top-level key from a later server is dropped (019 R13). */
const pulledWorkoutSchema = z.object(workoutShape);
const WORKOUT_FIELDS: ReadonlySet<string> = new Set(Object.keys(workoutShape));

const SNAKE: Partial<Record<keyof FitnessWorkoutLog, string>> = {
  calendarDate: "calendar_date",
  sessionTemplateId: "session_template_id",
  scheduledSessionId: "scheduled_session_id",
  startedAt: "started_at",
  completedAt: "completed_at",
  catalogVersion: "catalog_version",
  loggedExercises: "logged_exercises",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
};

const snakeOf = (field: string): string => SNAKE[field as keyof FitnessWorkoutLog] ?? field;
const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));
const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export const fitnessWorkoutLogWireSchema = z.strictObject({
  id: workoutShape.id,
  status: workoutShape.status,
  calendar_date: workoutShape.calendarDate,
  session_template_id: workoutShape.sessionTemplateId,
  scheduled_session_id: workoutShape.scheduledSessionId,
  title: workoutShape.title,
  started_at: workoutShape.startedAt,
  completed_at: workoutShape.completedAt,
  catalog_version: workoutShape.catalogVersion,
  logged_exercises: workoutShape.loggedExercises,
  recovery: workoutShape.recovery,
  deleted_at: workoutShape.deletedAt,
  fields_updated_at: workoutShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});

export type FitnessWorkoutLogWire = z.infer<typeof fitnessWorkoutLogWireSchema>;

export function fitnessWorkoutLogToWire(
  log: FitnessWorkoutLog,
  serverUpdatedAt: string | null = null,
): FitnessWorkoutLogWire {
  const { fieldsUpdatedAt, ...rest } = log;
  return {
    ...(mapKeys(rest, snakeOf) as Omit<
      FitnessWorkoutLogWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

export function wireToFitnessWorkoutLog(wire: FitnessWorkoutLogWire): FitnessWorkoutLog {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledWorkoutSchema.parse({
    ...mapKeys(rest, camelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, camelOf), WORKOUT_FIELDS),
  }) as FitnessWorkoutLog;
}

const MERGED_WORKOUT_FIELDS = [
  "status",
  "calendar_date",
  "session_template_id",
  "scheduled_session_id",
  "title",
  "started_at",
  "completed_at",
  "catalog_version",
  "logged_exercises",
  "recovery",
  "deleted_at",
] as const satisfies readonly (keyof FitnessWorkoutLogWire)[];

export function mergeFitnessWorkoutLog(
  local: FitnessWorkoutLogWire,
  remote: FitnessWorkoutLogWire,
): FitnessWorkoutLogWire {
  return mergeLwwWire(local, remote, MERGED_WORKOUT_FIELDS);
}

export function validateLoggedExercises(exercises: LoggedExercise[]): string | null {
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      const parsed = setRowSchema.safeParse(set);
      if (!parsed.success) return parsed.error.issues[0]?.message ?? "invalid set";
    }
  }
  return null;
}

export type FitnessSkipRecord = {
  id: string;
  calendarDate: string;
  scheduledSessionId: string;
  sessionTemplateId: string | null;
  titleSnapshot: string | null;
  note: string | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

const skipShape = {
  id: z.uuid(),
  calendarDate: calendarDate,
  scheduledSessionId: z.string().uuid(),
  sessionTemplateId: z.string().uuid().nullable(),
  titleSnapshot: z.string().trim().min(1).max(200).nullable().default(null),
  note: z.string().max(2000).nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

export const fitnessSkipRecordSchema = z.strictObject(skipShape);

const pulledSkipSchema = z.object(skipShape);
const SKIP_FIELDS: ReadonlySet<string> = new Set(Object.keys(skipShape));

const SKIP_SNAKE: Partial<Record<keyof FitnessSkipRecord, string>> = {
  calendarDate: "calendar_date",
  scheduledSessionId: "scheduled_session_id",
  sessionTemplateId: "session_template_id",
  titleSnapshot: "title_snapshot",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
};

const skipSnakeOf = (field: string): string =>
  SKIP_SNAKE[field as keyof FitnessSkipRecord] ?? field;
const skipCamelOf = (field: string): string =>
  Object.fromEntries(Object.entries(SKIP_SNAKE).map(([c, s]) => [s, c]))[field] ?? field;

export const fitnessSkipRecordWireSchema = z.strictObject({
  id: skipShape.id,
  calendar_date: skipShape.calendarDate,
  scheduled_session_id: skipShape.scheduledSessionId,
  session_template_id: skipShape.sessionTemplateId,
  title_snapshot: skipShape.titleSnapshot,
  note: skipShape.note,
  deleted_at: skipShape.deletedAt,
  fields_updated_at: skipShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});

export type FitnessSkipRecordWire = z.infer<typeof fitnessSkipRecordWireSchema>;

export function fitnessSkipRecordToWire(
  record: FitnessSkipRecord,
  serverUpdatedAt: string | null = null,
): FitnessSkipRecordWire {
  const { fieldsUpdatedAt, ...rest } = record;
  return {
    ...(mapKeys(rest, skipSnakeOf) as Omit<
      FitnessSkipRecordWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, skipSnakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

export function wireToFitnessSkipRecord(wire: FitnessSkipRecordWire): FitnessSkipRecord {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledSkipSchema.parse({
    ...mapKeys(rest, skipCamelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, skipCamelOf), SKIP_FIELDS),
  }) as FitnessSkipRecord;
}

const MERGED_SKIP_FIELDS = [
  "calendar_date",
  "scheduled_session_id",
  "session_template_id",
  "title_snapshot",
  "note",
  "deleted_at",
] as const satisfies readonly (keyof FitnessSkipRecordWire)[];

export function mergeFitnessSkipRecord(
  local: FitnessSkipRecordWire,
  remote: FitnessSkipRecordWire,
): FitnessSkipRecordWire {
  return mergeLwwWire(local, remote, MERGED_SKIP_FIELDS);
}

export type FitnessUserSettings = {
  id: string;
  chargeUnit: "kg" | "lb";
  adherenceTrackingEnabled: boolean;
  adherenceMinWorkoutsPerWeek: number;
  /**
   * 019 (FR-034): progression suggestions on or off. Absent on a row written before 019, which
   * reads as on (`suggestionsEnabled`).
   */
  progressionSuggestionsEnabled?: boolean;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

export const FITNESS_SETTINGS_SINGLETON_ID = "ffffffff-ffff-4fff-8fff-ffffffff0001";

const settingsShape = {
  id: z.uuid(),
  chargeUnit: z.enum(["kg", "lb"]),
  adherenceTrackingEnabled: z.boolean(),
  adherenceMinWorkoutsPerWeek: z.number().int().min(1).max(14),
  progressionSuggestionsEnabled: z.boolean().optional(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

export const fitnessUserSettingsSchema = z.strictObject(settingsShape);

const pulledSettingsSchema = z.object(settingsShape);
const SETTINGS_FIELDS: ReadonlySet<string> = new Set(Object.keys(settingsShape));

const SETTINGS_SNAKE: Partial<Record<keyof FitnessUserSettings, string>> = {
  chargeUnit: "charge_unit",
  adherenceTrackingEnabled: "adherence_tracking_enabled",
  adherenceMinWorkoutsPerWeek: "adherence_min_workouts_per_week",
  progressionSuggestionsEnabled: "progression_suggestions_enabled",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
};

const settingsSnakeOf = (field: string): string =>
  SETTINGS_SNAKE[field as keyof FitnessUserSettings] ?? field;
const settingsCamelOf = (field: string): string =>
  Object.fromEntries(Object.entries(SETTINGS_SNAKE).map(([c, s]) => [s, c]))[field] ?? field;

export const fitnessUserSettingsWireSchema = z.strictObject({
  id: settingsShape.id,
  charge_unit: settingsShape.chargeUnit,
  adherence_tracking_enabled: settingsShape.adherenceTrackingEnabled,
  adherence_min_workouts_per_week: settingsShape.adherenceMinWorkoutsPerWeek,
  /**
   * 019 (FR-034): optional on push, so a client from before 019 can still send its row; the
   * merge then keeps the stored value (`mergeFitnessUserSettings`). The pull always has it.
   */
  progression_suggestions_enabled: settingsShape.progressionSuggestionsEnabled,
  deleted_at: settingsShape.deletedAt,
  fields_updated_at: settingsShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});

export type FitnessUserSettingsWire = z.infer<typeof fitnessUserSettingsWireSchema>;

export function fitnessUserSettingsToWire(
  settings: FitnessUserSettings,
  serverUpdatedAt: string | null = null,
): FitnessUserSettingsWire {
  const { fieldsUpdatedAt, ...rest } = settings;
  return {
    ...(mapKeys(rest, settingsSnakeOf) as Omit<
      FitnessUserSettingsWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, settingsSnakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

export function wireToFitnessUserSettings(wire: FitnessUserSettingsWire): FitnessUserSettings {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledSettingsSchema.parse({
    ...mapKeys(rest, settingsCamelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, settingsCamelOf), SETTINGS_FIELDS),
  }) as FitnessUserSettings;
}

const MERGED_SETTINGS_FIELDS = [
  "charge_unit",
  "adherence_tracking_enabled",
  "adherence_min_workouts_per_week",
  "progression_suggestions_enabled",
  "deleted_at",
] as const satisfies readonly (keyof FitnessUserSettingsWire)[];

/** Settings a row from an older client may lack: absent means « keep the other side's value ». */
const OPTIONAL_SETTINGS_FIELDS = ["progression_suggestions_enabled"] as const;

/** `side` with each optional setting it lacks taken from `other`, stamp included. */
function withOptionalSettingsFrom(
  side: FitnessUserSettingsWire,
  other: FitnessUserSettingsWire,
): FitnessUserSettingsWire {
  let filled = side;
  for (const field of OPTIONAL_SETTINGS_FIELDS) {
    if (side[field] !== undefined || other[field] === undefined) continue;
    const stamps = { ...filled.fields_updated_at };
    const stamp = other.fields_updated_at[field];
    if (stamp === undefined) delete stamps[field];
    else stamps[field] = stamp;
    filled = { ...filled, [field]: other[field], fields_updated_at: stamps };
  }
  return filled;
}

/**
 * Per-field LWW. A setting one side lacks (a row from before 019) never erases the other side's
 * value, whatever the stamps say.
 */
export function mergeFitnessUserSettings(
  local: FitnessUserSettingsWire,
  remote: FitnessUserSettingsWire,
): FitnessUserSettingsWire {
  return mergeLwwWire(
    withOptionalSettingsFrom(local, remote),
    withOptionalSettingsFrom(remote, local),
    MERGED_SETTINGS_FIELDS,
  );
}

/** Progression suggestions are on unless switched off (a row from before 019 has no value). */
export function suggestionsEnabled(
  settings: Pick<FitnessUserSettings, "progressionSuggestionsEnabled"> | undefined,
): boolean {
  return settings?.progressionSuggestionsEnabled !== false;
}

export function defaultFitnessUserSettings(
  id: string = FITNESS_SETTINGS_SINGLETON_ID,
): FitnessUserSettings {
  return fitnessUserSettingsSchema.parse({
    id,
    chargeUnit: "kg",
    adherenceTrackingEnabled: false,
    adherenceMinWorkoutsPerWeek: 1,
    progressionSuggestionsEnabled: true,
    deletedAt: null,
    fieldsUpdatedAt: {},
  }) as FitnessUserSettings;
}

export function kgToDisplay(kg: number, unit: "kg" | "lb"): number {
  if (unit === "kg") return kg;
  return Math.round(kg * 2.20462 * 10) / 10;
}

export function displayToKg(value: number, unit: "kg" | "lb"): number {
  if (unit === "kg") return value;
  return Math.round((value / 2.20462) * 100) / 100;
}
