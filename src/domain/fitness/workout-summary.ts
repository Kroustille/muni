import { workSets, type FitnessWorkoutLog } from "./workout-log";

/** « 5 exercices · 16 séries · 45 min » and the status label of a history row (FR-065). */
export type WorkoutSummary = {
  /** Exercises with a work set; every exercise while none has one yet. */
  exerciseCount: number;
  workSetCount: number;
  /** Null while in progress, or when the clock ran backwards. */
  durationMinutes: number | null;
  status: "inProgress" | "abandoned" | null;
};

export function workoutDurationMinutes(
  log: Pick<FitnessWorkoutLog, "startedAt" | "completedAt">,
): number | null {
  if (log.completedAt === null) return null;
  const ms = Date.parse(log.completedAt) - Date.parse(log.startedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round(ms / 60_000);
}

export function workoutSummary(log: FitnessWorkoutLog): WorkoutSummary {
  const counts = log.loggedExercises.map((exercise) => workSets(exercise).length);
  const done = counts.filter((count) => count > 0).length;
  return {
    exerciseCount: done > 0 ? done : log.loggedExercises.length,
    workSetCount: counts.reduce((sum, count) => sum + count, 0),
    durationMinutes: log.status === "in_progress" ? null : workoutDurationMinutes(log),
    status:
      log.status === "in_progress" ? "inProgress" : log.status === "abandoned" ? "abandoned" : null,
  };
}
