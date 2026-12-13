import type { LoadType, Measure } from "./catalog";
import type { ExerciseTarget } from "./exercise-target";
import { estimatedMax } from "./progression-rules";
import { workSets, type FitnessWorkoutLog, type LoggedExercise, type SetRow } from "./workout-log";

export type PersonalRecord = {
  exerciseId: string;
  maxChargeKg: number | null;
  maxRepsAtMaxCharge: number | null;
};

export function derivePersonalRecords(logs: FitnessWorkoutLog[]): Map<string, PersonalRecord> {
  const map = new Map<string, PersonalRecord>();
  for (const log of logs) {
    if (log.status !== "completed" || log.deletedAt !== null) continue;
    for (const exercise of log.loggedExercises) {
      const current = map.get(exercise.exerciseId) ?? {
        exerciseId: exercise.exerciseId,
        maxChargeKg: null,
        maxRepsAtMaxCharge: null,
      };
      for (const set of workSets(exercise)) {
        const charge = set.chargeKg ?? null;
        const reps = set.reps ?? null;
        if (charge !== null && (current.maxChargeKg === null || charge > current.maxChargeKg)) {
          current.maxChargeKg = charge;
          current.maxRepsAtMaxCharge = reps;
        } else if (
          charge !== null &&
          current.maxChargeKg !== null &&
          charge === current.maxChargeKg &&
          reps !== null &&
          (current.maxRepsAtMaxCharge === null || reps > current.maxRepsAtMaxCharge)
        ) {
          current.maxRepsAtMaxCharge = reps;
        }
      }
      map.set(exercise.exerciseId, current);
    }
  }
  return map;
}

export type ProgressionPoint = {
  calendarDate: string;
  workoutId: string;
  bestChargeKg: number | null;
  bestReps: number | null;
};

export function progressionSeriesForExercise(
  logs: FitnessWorkoutLog[],
  exerciseId: string,
): ProgressionPoint[] {
  const points: ProgressionPoint[] = [];
  const sorted = [...logs]
    .filter((l) => l.status === "completed" && l.deletedAt === null)
    .sort((a, b) => a.calendarDate.localeCompare(b.calendarDate));
  for (const log of sorted) {
    const exercise = log.loggedExercises.find((e) => e.exerciseId === exerciseId);
    if (exercise === undefined) continue;
    let bestCharge: number | null = null;
    let bestReps: number | null = null;
    for (const set of exercise.sets) {
      const c = set.chargeKg ?? null;
      const r = set.reps ?? null;
      if (c !== null && (bestCharge === null || c > bestCharge)) {
        bestCharge = c;
        bestReps = r;
      }
    }
    points.push({
      calendarDate: log.calendarDate,
      workoutId: log.id,
      bestChargeKg: bestCharge,
      bestReps,
    });
  }
  return points;
}

/** A PR beats a previous completed max charge; the first charge ever logged has nothing to beat. */
export function isPersonalRecordOnSave(
  priorLogs: FitnessWorkoutLog[],
  exerciseId: string,
  newSets: SetRow[],
): boolean {
  const priorMax = derivePersonalRecords(priorLogs).get(exerciseId)?.maxChargeKg ?? null;
  if (priorMax === null) return false;
  return newSets.some((set) => set.chargeKg !== undefined && set.chargeKg > priorMax);
}

export function bestSetFromExercise(exercise: LoggedExercise): {
  chargeKg: number | null;
  reps: number | null;
} {
  let bestCharge: number | null = null;
  let bestReps: number | null = null;
  for (const set of exercise.sets) {
    const c = set.chargeKg ?? null;
    if (c !== null && (bestCharge === null || c > bestCharge)) {
      bestCharge = c;
      bestReps = set.reps ?? null;
    }
  }
  return { chargeKg: bestCharge, reps: bestReps };
}

/* ---------------------------------------------------------------------------------------- */
/* 019: series per metric, target steps and records v2 (FR-050, FR-051, SC-005).             */
/* ---------------------------------------------------------------------------------------- */

export type ExerciseKind = { loadType: LoadType; measure: Measure };

/** What a curve can show (« Max estimé · Charge · Volume », « Répétitions · Total », …). */
export type ProgressionMetric =
  "e1rm" | "heaviest" | "volume" | "bestReps" | "totalReps" | "duration" | "assistance";

export function metricsFor(kind: ExerciseKind): ProgressionMetric[] {
  if (kind.measure === "time") return ["duration"];
  if (kind.loadType === "external") return ["e1rm", "heaviest", "volume"];
  if (kind.loadType === "assisted") return ["assistance"];
  return ["bestReps", "totalReps"];
}

/** Assistance goes down as the owner gets stronger. */
export function lowerIsBetter(metric: ProgressionMetric): boolean {
  return metric === "assistance";
}

const positive = (value: number | undefined): value is number => value !== undefined && value > 0;

function best(values: number[], lower: boolean): number | null {
  if (values.length === 0) return null;
  return lower ? Math.min(...values) : Math.max(...values);
}

function sum(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0);
}

/** The value of one séance for a metric, from its work sets; null when none carries it. */
export function metricValue(sets: SetRow[], metric: ProgressionMetric): number | null {
  switch (metric) {
    case "e1rm":
      return best(
        sets.flatMap((set) => {
          if (!positive(set.chargeKg) || set.reps === undefined) return [];
          const value = estimatedMax(set.chargeKg, set.reps);
          return value === null ? [] : [value];
        }),
        false,
      );
    case "heaviest":
      return best(sets.map((set) => set.chargeKg).filter(positive), false);
    case "volume":
      return sum(
        sets.flatMap((set) =>
          positive(set.chargeKg) && set.reps !== undefined ? [set.chargeKg * set.reps] : [],
        ),
      );
    case "bestReps":
      return best(sets.map((set) => set.reps).filter(positive), false);
    case "totalReps":
      return sum(sets.map((set) => set.reps).filter(positive));
    case "duration":
      return best(sets.map((set) => set.durationSeconds).filter(positive), false);
    case "assistance":
      return best(
        sets.flatMap((set) => (set.chargeKg === undefined ? [] : [set.chargeKg])),
        true,
      );
  }
}

/** Where the target line sits for a metric; null when the target says nothing about it. */
export function targetMetricValue(
  target: ExerciseTarget,
  metric: ProgressionMetric,
): number | null {
  const goalReps = target.repsMax ?? target.reps;
  switch (metric) {
    case "e1rm":
      return positive(target.loadKg) && goalReps !== undefined
        ? estimatedMax(target.loadKg, goalReps)
        : null;
    case "heaviest":
    case "assistance":
      return target.loadKg ?? null;
    case "volume":
      return positive(target.loadKg) && goalReps !== undefined && target.sets !== undefined
        ? target.sets * goalReps * target.loadKg
        : null;
    case "bestReps":
      return goalReps ?? null;
    case "totalReps":
      return goalReps !== undefined && target.sets !== undefined ? target.sets * goalReps : null;
    case "duration":
      return target.durationSeconds ?? null;
  }
}

type Occurrence = {
  log: FitnessWorkoutLog;
  sets: SetRow[];
  target: ExerciseTarget | undefined;
};

const countsTowardHistory = (log: FitnessWorkoutLog) =>
  log.status === "completed" && log.deletedAt === null;

const byDate = (a: FitnessWorkoutLog, b: FitnessWorkoutLog) =>
  a.calendarDate.localeCompare(b.calendarDate) || a.startedAt.localeCompare(b.startedAt);

/** The work sets of `exerciseId` in one workout (every row of it), and its first snapshot. */
function occurrenceIn(log: FitnessWorkoutLog, exerciseId: string): Occurrence | null {
  let found = false;
  const sets: SetRow[] = [];
  let target: ExerciseTarget | undefined;
  for (const exercise of log.loggedExercises) {
    if (exercise.exerciseId !== exerciseId) continue;
    found = true;
    sets.push(...workSets(exercise));
    target ??= exercise.target;
  }
  return found ? { log, sets, target } : null;
}

/** Completed, non-deleted workouts with this exercise, oldest first. */
function occurrences(logs: FitnessWorkoutLog[], exerciseId: string): Occurrence[] {
  return logs
    .filter(countsTowardHistory)
    .sort(byDate)
    .flatMap((log) => occurrenceIn(log, exerciseId) ?? []);
}

export type SeriesPoint = { calendarDate: string; workoutId: string; value: number };
/**
 * One step of the target line: where it sits for the metric (`value`, e.g. the estimated max a
 * 65 kg × 8–12 target is worth) and the newest target it stands for, as the séance states it.
 */
export type TargetStep = { fromDate: string; value: number; target: ExerciseTarget };

/** One point per séance (its best work set for the metric) and the target line in steps. */
export function progressionSeries(
  logs: FitnessWorkoutLog[],
  exerciseId: string,
  metric: ProgressionMetric,
): { points: SeriesPoint[]; targetSteps: TargetStep[] } {
  const points: SeriesPoint[] = [];
  const targetSteps: TargetStep[] = [];
  for (const { log, sets, target } of occurrences(logs, exerciseId)) {
    const value = metricValue(sets, metric);
    if (value !== null) {
      points.push({ calendarDate: log.calendarDate, workoutId: log.id, value });
    }
    const goal = target === undefined ? null : targetMetricValue(target, metric);
    if (target === undefined || goal === null) continue;
    const current = targetSteps.at(-1);
    if (current?.value === goal) current.target = target;
    else targetSteps.push({ fromDate: log.calendarDate, value: goal, target });
  }
  return { points, targetSteps };
}

export type RecordKind =
  "heaviest" | "e1rm" | "repsAtLoad" | "mostReps" | "longestHold" | "leastAssistance";

export type ExerciseRecord = {
  kind: RecordKind;
  value: number;
  /** The weight of the set (« 12 rép. à 60 kg ») or the reps at the heaviest weight. */
  chargeKg?: number;
  reps?: number;
  calendarDate: string;
  workoutId: string;
};

export function recordKindsFor(kind: ExerciseKind): RecordKind[] {
  if (kind.measure === "time") return ["longestHold"];
  if (kind.loadType === "external") return ["heaviest", "e1rm", "repsAtLoad"];
  if (kind.loadType === "assisted") return ["leastAssistance"];
  return ["mostReps"];
}

type Candidate = { value: number; chargeKg?: number; reps?: number };

/** The best set of one séance for a record, or null. Ties within a séance keep the first set. */
function candidateIn(sets: SetRow[], record: RecordKind): Candidate | null {
  let found: Candidate | null = null;
  const consider = (candidate: Candidate, better: (a: Candidate, b: Candidate) => boolean) => {
    if (found === null || better(candidate, found)) found = candidate;
  };
  for (const set of sets) {
    switch (record) {
      case "heaviest":
        if (positive(set.chargeKg)) {
          consider(
            { value: set.chargeKg, reps: set.reps },
            (a, b) => a.value > b.value || (a.value === b.value && (a.reps ?? 0) > (b.reps ?? 0)),
          );
        }
        break;
      case "e1rm": {
        const value =
          positive(set.chargeKg) && set.reps !== undefined
            ? estimatedMax(set.chargeKg, set.reps)
            : null;
        if (value !== null) {
          consider({ value, chargeKg: set.chargeKg, reps: set.reps }, (a, b) => a.value > b.value);
        }
        break;
      }
      case "repsAtLoad":
        if (positive(set.chargeKg) && positive(set.reps)) {
          consider(
            { value: set.reps, chargeKg: set.chargeKg },
            (a, b) =>
              a.value > b.value || (a.value === b.value && (a.chargeKg ?? 0) > (b.chargeKg ?? 0)),
          );
        }
        break;
      case "mostReps":
        if (positive(set.reps)) consider({ value: set.reps }, (a, b) => a.value > b.value);
        break;
      case "longestHold":
        if (positive(set.durationSeconds)) {
          consider({ value: set.durationSeconds }, (a, b) => a.value > b.value);
        }
        break;
      case "leastAssistance":
        if (set.chargeKg !== undefined) {
          consider({ value: set.chargeKg, reps: set.reps }, (a, b) => a.value < b.value);
        }
        break;
    }
  }
  return found;
}

/** `a` beats `b` for this record (a strict improvement: a tie keeps the earlier one). */
function beats(record: RecordKind, a: Candidate, b: Candidate): boolean {
  if (record === "leastAssistance") return a.value < b.value;
  if (record === "repsAtLoad") {
    return a.value > b.value || (a.value === b.value && (a.chargeKg ?? 0) > (b.chargeKg ?? 0));
  }
  return a.value > b.value;
}

/** Records of one exercise over completed, non-deleted workouts, with the date each was set. */
export function exerciseRecords(
  logs: FitnessWorkoutLog[],
  exerciseId: string,
  kind: ExerciseKind,
): ExerciseRecord[] {
  const history = occurrences(logs, exerciseId);
  return recordKindsFor(kind).flatMap((record) => {
    let held: ExerciseRecord | null = null;
    for (const { log, sets } of history) {
      const candidate = candidateIn(sets, record);
      if (candidate === null) continue;
      if (held === null || beats(record, candidate, held)) {
        held = { kind: record, ...candidate, calendarDate: log.calendarDate, workoutId: log.id };
      }
    }
    return held === null ? [] : [held];
  });
}

/** Records whose beating earns the badge: the ones a single set can improve. */
const BADGE_RECORDS: ReadonlySet<RecordKind> = new Set([
  "heaviest",
  "e1rm",
  "mostReps",
  "longestHold",
  "leastAssistance",
]);

/**
 * Records `workout` beats, per exercise, against the workouts started before it (in progress
 * or finished). The first time an exercise is logged never counts.
 */
export function recordsBeaten(
  workout: FitnessWorkoutLog,
  logs: FitnessWorkoutLog[],
  kindOf: (exerciseId: string) => ExerciseKind,
): Map<string, ExerciseRecord[]> {
  const startedAt = Date.parse(workout.startedAt);
  const prior = logs.filter(
    (log) => log.id !== workout.id && Date.parse(log.startedAt) < startedAt,
  );
  const beaten = new Map<string, ExerciseRecord[]>();
  for (const exerciseId of new Set(workout.loggedExercises.map((e) => e.exerciseId))) {
    const held = exerciseRecords(prior, exerciseId, kindOf(exerciseId));
    const sets = occurrenceIn(workout, exerciseId)?.sets ?? [];
    const now = held.flatMap((record) => {
      if (!BADGE_RECORDS.has(record.kind)) return [];
      const candidate = candidateIn(sets, record.kind);
      if (candidate === null || !beats(record.kind, candidate, record)) return [];
      return [
        {
          kind: record.kind,
          ...candidate,
          calendarDate: workout.calendarDate,
          workoutId: workout.id,
        },
      ];
    });
    if (now.length > 0) beaten.set(exerciseId, now);
  }
  return beaten;
}

const EXTERNAL_REPS: ExerciseKind = { loadType: "external", measure: "reps" };

/** Exercises of `workout` that beat a record (019: work sets only, records v2). */
export function personalRecordExerciseIds(
  workout: FitnessWorkoutLog,
  logs: FitnessWorkoutLog[],
  kindOf: (exerciseId: string) => ExerciseKind = () => EXTERNAL_REPS,
): Set<string> {
  return new Set(recordsBeaten(workout, logs, kindOf).keys());
}

export type ExerciseUse = {
  exerciseId: string;
  nameFrSnapshot: string;
  lastDate: string;
  lastWorkoutId: string;
  /** The work sets of its last séance. */
  lastSets: SetRow[];
};

/** Every exercise ever logged in a finished workout, by last use (Exercices, FR-052). */
export function exercisesByLastUse(logs: FitnessWorkoutLog[]): ExerciseUse[] {
  const uses = new Map<string, ExerciseUse>();
  for (const log of logs.filter(countsTowardHistory).sort(byDate)) {
    for (const exercise of log.loggedExercises) {
      const sets = occurrenceIn(log, exercise.exerciseId)?.sets ?? [];
      if (sets.length === 0) continue;
      uses.set(exercise.exerciseId, {
        exerciseId: exercise.exerciseId,
        nameFrSnapshot: exercise.nameFrSnapshot,
        lastDate: log.calendarDate,
        lastWorkoutId: log.id,
        lastSets: sets,
      });
    }
  }
  return [...uses.values()].sort(
    (a, b) =>
      b.lastDate.localeCompare(a.lastDate) || a.nameFrSnapshot.localeCompare(b.nameFrSnapshot),
  );
}

export type ExerciseOccurrence = {
  workoutId: string;
  calendarDate: string;
  title: string;
  sets: SetRow[];
};

/** The séances of one exercise, newest first, with their work sets (« 3 déc. · 60 × 12, 11 »). */
export function exerciseOccurrences(
  logs: FitnessWorkoutLog[],
  exerciseId: string,
): ExerciseOccurrence[] {
  return occurrences(logs, exerciseId)
    .filter(({ sets }) => sets.length > 0)
    .map(({ log, sets }) => ({
      workoutId: log.id,
      calendarDate: log.calendarDate,
      title: log.title,
      sets,
    }))
    .reverse();
}

/** The kind of an exercise missing from the catalog, read from its logged work sets. */
export function kindFromHistory(logs: FitnessWorkoutLog[], exerciseId: string): ExerciseKind {
  const sets = occurrences(logs, exerciseId).flatMap((occurrence) => occurrence.sets);
  if (sets.some((set) => positive(set.chargeKg))) return { loadType: "external", measure: "reps" };
  if (sets.some((set) => positive(set.durationSeconds) && set.reps === undefined)) {
    return { loadType: "bodyweight", measure: "time" };
  }
  return { loadType: "bodyweight", measure: "reps" };
}
