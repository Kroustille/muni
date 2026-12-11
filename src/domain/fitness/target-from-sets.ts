import type { LoadType, Measure } from "./catalog";
import { roundLoad, TARGET_LIMITS, type ExerciseTarget } from "./exercise-target";
import type { SetRow } from "./workout-log";

const defined = (values: (number | undefined)[]) =>
  values.filter((value): value is number => value !== undefined);

/**
 * A target taken from what was done (« Enregistrer comme séance », and rule R0 of the
 * progression contract): as many sets as work sets, the lowest reps or the shortest duration,
 * and the heaviest weight (the heaviest added weight when there is one, the lowest assistance).
 */
export function targetFromWorkSets(
  workSets: SetRow[],
  loadType: LoadType,
  measure: Measure,
): ExerciseTarget {
  if (workSets.length === 0) return {};
  const target: ExerciseTarget = { sets: Math.min(workSets.length, TARGET_LIMITS.setsMax) };

  if (measure === "time") {
    const durations = defined(workSets.map((set) => set.durationSeconds)).filter((d) => d > 0);
    if (durations.length > 0) {
      target.durationSeconds = Math.min(Math.min(...durations), TARGET_LIMITS.durationMaxSeconds);
    }
  } else {
    const reps = defined(workSets.map((set) => set.reps)).filter((r) => r > 0);
    if (reps.length > 0) target.reps = Math.min(Math.min(...reps), TARGET_LIMITS.repsMax);
  }

  const loads = defined(workSets.map((set) => set.chargeKg))
    .filter((load) => load <= TARGET_LIMITS.loadMaxKg)
    .map(roundLoad);
  if (loads.length > 0) {
    if (loadType === "external") target.loadKg = Math.max(...loads);
    if (loadType === "bodyweight" && Math.max(...loads) > 0) target.loadKg = Math.max(...loads);
    if (loadType === "assisted") target.loadKg = Math.min(...loads);
  }
  return target;
}
