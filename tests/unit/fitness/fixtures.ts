/**
 * 019 fixture builders: séance templates (with and without targets), logged workouts with done,
 * warm-up and legacy sets, target snapshots, histories and catalog v2 entries. Every builder
 * takes overrides and returns a fresh object, so a test never shares state with another.
 */
import type { ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import type { ExerciseTarget, TemplateTargetFields } from "@/domain/fitness/exercise-target";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate, TemplateExercise } from "@/domain/fitness/session-template";
import type {
  FitnessSkipRecord,
  FitnessUserSettings,
  FitnessWorkoutLog,
  LoggedExercise,
  SetRow,
} from "@/domain/fitness/workout-log";
import { FITNESS_SETTINGS_SINGLETON_ID } from "@/domain/fitness/workout-log";

export const STAMP = "1765390000000-0-dev1";

/** The target fields of a template row (data-model § TemplateExercise v2). */
export type TargetFields = TemplateTargetFields;

export type TemplateRowV2 = TemplateExercise;

/** The target snapshot of a logged exercise (data-model `ExerciseTarget`). */
export type TargetSnapshot = ExerciseTarget;

export type SetRowV2 = SetRow;

export type LoggedExerciseV2 = LoggedExercise;

export type CatalogEntryV2 = ExerciseCatalogEntry;

let sequence = 0;

/** A fresh v4 uuid, stable in shape and unique within a run. */
export function uuid(): string {
  sequence += 1;
  const tail = sequence.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${tail}`;
}

// ---------------------------------------------------------------------------------------------
// Template rows and templates
// ---------------------------------------------------------------------------------------------

/** A 008 row: only `defaultSetCount` / `targetReps`, no key (a pre-019 row). */
export function legacyTemplateRow(overrides: Partial<TemplateRowV2> = {}): TemplateRowV2 {
  return { exerciseId: "pompes", defaultSetCount: 3, targetReps: 15, ...overrides };
}

/** A 019 row with a key and no target. */
export function templateRow(overrides: Partial<TemplateRowV2> = {}): TemplateRowV2 {
  return { exerciseId: "pompes", key: uuid(), ...overrides };
}

/** A 019 row with a rep-range target at a weight (« 3 × 8–12 · 60 kg »). */
export function rangeTemplateRow(overrides: Partial<TemplateRowV2> = {}): TemplateRowV2 {
  return templateRow({
    exerciseId: "developpe-couche-barre",
    defaultSetCount: 3,
    targetReps: 8,
    targetRepsMax: 12,
    targetLoadKg: 60,
    restSeconds: 120,
    ...overrides,
  });
}

/** A 019 row with a fixed target (« 3 × 15 »). */
export function fixedTemplateRow(overrides: Partial<TemplateRowV2> = {}): TemplateRowV2 {
  return templateRow({ exerciseId: "pompes", defaultSetCount: 3, targetReps: 15, ...overrides });
}

/** A 019 row with a timed target (« 3 × 45 s »). */
export function timedTemplateRow(overrides: Partial<TemplateRowV2> = {}): TemplateRowV2 {
  return templateRow({
    exerciseId: "planche",
    defaultSetCount: 3,
    targetDurationSeconds: 45,
    ...overrides,
  });
}

export function template(
  overrides: Partial<Omit<FitnessSessionTemplate, "templateExercises">> & {
    templateExercises?: TemplateRowV2[];
  } = {},
): FitnessSessionTemplate {
  return {
    id: uuid(),
    title: "Haut du corps",
    sortOrder: 0,
    templateExercises: [rangeTemplateRow(), fixedTemplateRow(), timedTemplateRow()],
    deletedAt: null,
    fieldsUpdatedAt: { title: STAMP, templateExercises: STAMP, sortOrder: STAMP },
    ...overrides,
  } as FitnessSessionTemplate;
}

/** A template with the 008 shape only: no keys, no 019 target fields. */
export function legacyTemplate(overrides: Partial<FitnessSessionTemplate> = {}) {
  return template({
    templateExercises: [
      legacyTemplateRow(),
      legacyTemplateRow({ exerciseId: "developpe-couche-barre", targetReps: 10 }),
    ],
    ...overrides,
  });
}

// ---------------------------------------------------------------------------------------------
// Sets, logged exercises and workouts
// ---------------------------------------------------------------------------------------------

/** A validated set (019). */
export function doneSet(overrides: Partial<SetRowV2> = {}): SetRowV2 {
  return { reps: 12, chargeKg: 60, done: true, ...overrides };
}

/** A warm-up set: never a work set. */
export function warmupSet(overrides: Partial<SetRowV2> = {}): SetRowV2 {
  return { reps: 10, chargeKg: 30, done: true, warmup: true, ...overrides };
}

/** A pre-019 set: no `done` flag; performed because it holds a value. */
export function legacySet(overrides: Partial<SetRowV2> = {}): SetRowV2 {
  return { reps: 12, chargeKg: 60, ...overrides };
}

/** A set row shown with placeholders only: nothing typed, not validated. */
export function emptySet(): SetRowV2 {
  return {};
}

export function loggedExercise(overrides: Partial<LoggedExerciseV2> = {}): LoggedExerciseV2 {
  return {
    exerciseId: "developpe-couche-barre",
    nameFrSnapshot: "Développé couché à la barre",
    sets: [doneSet(), doneSet(), doneSet()],
    ...overrides,
  };
}

/** A logged exercise started from a template row: its key and its target snapshot. */
export function loggedFromRow(
  row: TemplateRowV2,
  sets: SetRowV2[],
  overrides: Partial<LoggedExerciseV2> = {},
): LoggedExerciseV2 {
  return loggedExercise({
    exerciseId: row.exerciseId,
    nameFrSnapshot: row.exerciseId,
    templateExerciseKey: row.key,
    target: snapshotOf(row),
    sets,
    ...overrides,
  });
}

/** The target snapshot of a template row (`defaultSetCount → sets`, `targetReps → reps`…). */
export function snapshotOf(row: TargetFields): TargetSnapshot {
  const snapshot: TargetSnapshot = {};
  if (row.defaultSetCount !== undefined) snapshot.sets = row.defaultSetCount;
  if (row.targetReps !== undefined) snapshot.reps = row.targetReps;
  if (row.targetRepsMax !== undefined) snapshot.repsMax = row.targetRepsMax;
  if (row.targetLoadKg !== undefined) snapshot.loadKg = row.targetLoadKg;
  if (row.targetDurationSeconds !== undefined) snapshot.durationSeconds = row.targetDurationSeconds;
  if (row.restSeconds !== undefined) snapshot.restSeconds = row.restSeconds;
  if (row.loadStepKg !== undefined) snapshot.loadStepKg = row.loadStepKg;
  if (row.progression !== undefined) snapshot.progression = row.progression;
  return snapshot;
}

export function workoutLog(
  overrides: Partial<Omit<FitnessWorkoutLog, "loggedExercises">> & {
    loggedExercises?: LoggedExerciseV2[];
  } = {},
): FitnessWorkoutLog {
  const calendarDate = overrides.calendarDate ?? "2026-12-01";
  return {
    id: uuid(),
    status: "completed",
    calendarDate,
    sessionTemplateId: null,
    scheduledSessionId: null,
    title: "Haut du corps",
    startedAt: `${calendarDate}T18:00:00.000Z`,
    completedAt: `${calendarDate}T18:45:00.000Z`,
    catalogVersion: 1,
    loggedExercises: [loggedExercise()],
    recovery: null,
    deletedAt: null,
    fieldsUpdatedAt: { status: STAMP, loggedExercises: STAMP, title: STAMP },
    ...overrides,
  } as FitnessWorkoutLog;
}

// ---------------------------------------------------------------------------------------------
// Planning: planned séances and « Passer »
// ---------------------------------------------------------------------------------------------

/** A séance planned on `calendarDate` (default 2026-12-09) from `sessionTemplateId`. */
export function scheduledSession(
  overrides: Partial<FitnessScheduledSession> = {},
): FitnessScheduledSession {
  return {
    id: uuid(),
    calendarDate: "2026-12-09",
    sessionTemplateId: uuid(),
    sortOrder: 0,
    titleSnapshot: null,
    templateExercisesSnapshot: null,
    deletedAt: null,
    fieldsUpdatedAt: { calendarDate: STAMP, sessionTemplateId: STAMP, sortOrder: STAMP },
    ...overrides,
  };
}

/** « Passer » on a planned séance, on its own day. */
export function skipRecord(
  planned: FitnessScheduledSession,
  overrides: Partial<FitnessSkipRecord> = {},
): FitnessSkipRecord {
  return {
    id: uuid(),
    calendarDate: planned.calendarDate,
    scheduledSessionId: planned.id,
    sessionTemplateId: planned.sessionTemplateId,
    titleSnapshot: "Haut du corps",
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: { scheduledSessionId: STAMP, calendarDate: STAMP, titleSnapshot: STAMP },
    ...overrides,
  };
}

/** One day after `date` (YYYY-MM-DD), `days` times. */
export function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/**
 * Completed workouts of one template row, oldest first in `sessions`, returned **newest first**
 * (the order the progression rules read). Each session lists its sets; the snapshot is the row's
 * target unless the session gives its own (`null` for a legacy séance with no snapshot).
 */
export function rowHistory(input: {
  templateId: string;
  row: TemplateRowV2;
  sessions: { sets: SetRowV2[]; target?: TargetSnapshot | null }[];
  firstDate?: string;
  everyDays?: number;
}): FitnessWorkoutLog[] {
  const first = input.firstDate ?? "2026-11-01";
  const every = input.everyDays ?? 3;
  const logs = input.sessions.map((session, index) => {
    const exercise = loggedFromRow(input.row, session.sets);
    if (session.target === null) {
      delete exercise.target;
      delete exercise.templateExerciseKey;
    } else if (session.target !== undefined) {
      exercise.target = session.target;
    }
    return workoutLog({
      sessionTemplateId: input.templateId,
      calendarDate: addDays(first, index * every),
      loggedExercises: [exercise],
    });
  });
  return logs.reverse();
}

/** `count` identical sets. */
export function sets(count: number, set: SetRowV2): SetRowV2[] {
  return Array.from({ length: count }, () => ({ ...set }));
}

// ---------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------

export function settings(overrides: Partial<FitnessUserSettings> = {}): FitnessUserSettings {
  return {
    id: FITNESS_SETTINGS_SINGLETON_ID,
    chargeUnit: "kg",
    adherenceTrackingEnabled: false,
    adherenceMinWorkoutsPerWeek: 1,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

// ---------------------------------------------------------------------------------------------
// Catalog v2 entries
// ---------------------------------------------------------------------------------------------

export const catalogEntries = {
  /** Loaded, barbell: step 2.5 kg. */
  external: {
    id: "developpe-couche-barre",
    nameFr: "Développé couché à la barre",
    nameEn: "Barbell bench press",
    category: "pectoraux",
    equipment: ["barre", "banc"],
    modality: "strength",
    tags: ["push"],
  },
  dumbbells: {
    id: "developpe-halteres",
    nameFr: "Développé haltères",
    nameEn: "Dumbbell press",
    category: "pectoraux",
    equipment: ["haltères", "banc"],
    modality: "strength",
  },
  kettlebell: {
    id: "kettlebell-swing",
    nameFr: "Swing kettlebell",
    nameEn: "Kettlebell swing",
    category: "fessiers",
    equipment: ["kettlebell"],
    modality: "strength",
  },
  machine: {
    id: "presse-cuisses",
    nameFr: "Presse à cuisses",
    nameEn: "Leg press",
    category: "quadriceps",
    equipment: ["machine"],
    modality: "strength",
  },
  /** Bodyweight with a harder variant. */
  bodyweight: {
    id: "pompes-inclinees",
    nameFr: "Pompes inclinées",
    nameEn: "Incline push-up",
    category: "pectoraux",
    equipment: ["poids du corps"],
    modality: "strength",
    harderVariantId: "pompes",
  },
  pushUps: {
    id: "pompes",
    nameFr: "Pompes",
    nameEn: "Push-up",
    category: "pectoraux",
    equipment: ["poids du corps"],
    modality: "strength",
    harderVariantId: "pompes-declivees",
  },
  /** Assisted machine: lower is better. */
  assisted: {
    id: "tractions-assistees",
    nameFr: "Tractions assistées",
    nameEn: "Assisted pull-up",
    category: "dos",
    equipment: ["machine"],
    modality: "strength",
    load: "assisted",
    harderVariantId: "traction-supination",
  },
  /** Timed hold. */
  timed: {
    id: "planche",
    nameFr: "Planche",
    nameEn: "Plank",
    category: "abdominaux",
    equipment: ["poids du corps"],
    modality: "strength",
    measure: "time",
  },
  cardio: {
    id: "course-footing",
    nameFr: "Course (footing)",
    nameEn: "Easy run",
    category: "cardio",
    equipment: ["aucun"],
    modality: "cardio",
  },
  mobility: {
    id: "etirement-ischios",
    nameFr: "Étirement des ischios",
    nameEn: "Hamstring stretch",
    category: "mobilite",
    equipment: ["aucun"],
    modality: "mobility",
  },
} satisfies Record<string, CatalogEntryV2>;
