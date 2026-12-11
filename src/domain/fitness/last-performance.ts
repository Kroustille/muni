import { workSets, type FitnessWorkoutLog, type LoggedExercise, type SetRow } from "./workout-log";

/** « Précédent » (FR-022): the work sets of the last time an exercise was done. */
export type LastPerformance = {
  workoutId: string;
  calendarDate: string;
  /** True when it comes from the same séance's row (or its legacy match). */
  sameSession: boolean;
  /** Work sets only (warm-ups and unvalidated sets left out), in order. */
  sets: SetRow[];
};

export type LastPerformanceQuery = {
  logs: FitnessWorkoutLog[];
  exerciseId: string;
  /** The template row being logged; none for a free workout. */
  templateExerciseKey?: string | null;
  sessionTemplateId?: string | null;
  /** The workout being logged. */
  excludeWorkoutId?: string;
};

/** Completed and not deleted, newest first. */
function history(logs: FitnessWorkoutLog[], excludeWorkoutId?: string): FitnessWorkoutLog[] {
  return logs
    .filter(
      (log) => log.status === "completed" && log.deletedAt === null && log.id !== excludeWorkoutId,
    )
    .sort(
      (a, b) =>
        b.calendarDate.localeCompare(a.calendarDate) ||
        (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt),
    );
}

/**
 * The exercise of a log that stands for a template row: the one with its key, or, in a legacy
 * log of the same séance (no keys), the first one with the same exercise id.
 */
export function rowExerciseIn(
  log: FitnessWorkoutLog,
  row: { exerciseId: string; key?: string | null },
  sessionTemplateId: string | null | undefined,
): LoggedExercise | undefined {
  if (row.key !== undefined && row.key !== null) {
    const keyed = log.loggedExercises.find((exercise) => exercise.templateExerciseKey === row.key);
    if (keyed !== undefined) return keyed;
  }
  if (sessionTemplateId === undefined || sessionTemplateId === null) return undefined;
  if (log.sessionTemplateId !== sessionTemplateId) return undefined;
  const first = log.loggedExercises.find((exercise) => exercise.exerciseId === row.exerciseId);
  const legacy = first !== undefined && (first.templateExerciseKey ?? null) === null;
  return legacy ? first : undefined;
}

function found(log: FitnessWorkoutLog, sets: SetRow[], sameSession: boolean): LastPerformance {
  return { workoutId: log.id, calendarDate: log.calendarDate, sameSession, sets };
}

/** The same séance's last occurrence first, then any workout's (FR-022, edge case « two séances »). */
export function lastPerformance(query: LastPerformanceQuery): LastPerformance | null {
  const logs = history(query.logs, query.excludeWorkoutId);
  const row = { exerciseId: query.exerciseId, key: query.templateExerciseKey };

  for (const log of logs) {
    const exercise = rowExerciseIn(log, row, query.sessionTemplateId);
    const sets = exercise === undefined ? [] : workSets(exercise);
    if (sets.length > 0) return found(log, sets, true);
  }
  for (const log of logs) {
    for (const exercise of log.loggedExercises) {
      if (exercise.exerciseId !== query.exerciseId) continue;
      const sets = workSets(exercise);
      if (sets.length > 0) return found(log, sets, false);
    }
  }
  return null;
}
