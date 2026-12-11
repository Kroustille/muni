import type { LoadType, Measure } from "./catalog";
import type { ExerciseTarget } from "./exercise-target";
import type { LastPerformance } from "./last-performance";
import type { SetRow } from "./workout-log";

/** What an empty set row shows, greyed; stored only when ✓ is tapped (FR-022, FR-023). */
export type SetPlaceholder = {
  chargeKg?: number;
  reps?: number;
  durationSeconds?: number;
};

export type SetPlaceholderInput = {
  loadType: LoadType;
  measure: Measure;
  /** The snapshot taken when the séance started. */
  target?: ExerciseTarget;
  last: LastPerformance | null;
  /** Position among the exercise's non-warm-up rows. */
  setIndex: number;
  /** The previous row's values (or placeholders), for a set added with « + Série ». */
  previous?: SetPlaceholder;
  warmup?: boolean;
};

const sameWeight = (a: number | undefined, b: number | undefined) => (a ?? 0) === (b ?? 0);

function compact(placeholder: SetPlaceholder): SetPlaceholder {
  return Object.fromEntries(
    Object.entries(placeholder).filter(([, value]) => value !== undefined),
  ) as SetPlaceholder;
}

/**
 * Field by field: the target snapshot, then last time's set at the same index, then the previous
 * set. A set past the target's count (« + Série ») takes the previous set first. For a range,
 * the reps are last time's when they fell inside it at the same weight, otherwise its bottom.
 */
export function setPlaceholders(input: SetPlaceholderInput): SetPlaceholder {
  if (input.warmup === true) return {};
  const { target = {}, setIndex, previous = {} } = input;
  const lastSet = input.last?.sets[setIndex];
  const extra = target.sets !== undefined && setIndex >= target.sets;
  const pick = <K extends keyof SetPlaceholder>(fromTarget: number | undefined, key: K) =>
    extra
      ? (previous[key] ?? fromTarget ?? lastSet?.[key])
      : (fromTarget ?? lastSet?.[key] ?? previous[key]);

  const chargeKg = input.loadType === "none" ? undefined : pick(target.loadKg, "chargeKg");

  if (input.measure === "time") {
    return compact({ chargeKg, durationSeconds: pick(target.durationSeconds, "durationSeconds") });
  }

  let targetReps = target.reps;
  if (target.reps !== undefined && target.repsMax !== undefined && lastSet?.reps !== undefined) {
    const inside = lastSet.reps >= target.reps && lastSet.reps <= target.repsMax;
    if (inside && sameWeight(lastSet.chargeKg, chargeKg)) targetReps = lastSet.reps;
  }
  return compact({ chargeKg, reps: pick(targetReps, "reps") });
}

/** Each row's placeholders, in order: warm-ups get none; work sets count from 0. */
export function placeholdersForSets(input: {
  loadType: LoadType;
  measure: Measure;
  sets: SetRow[];
  target?: ExerciseTarget;
  last: LastPerformance | null;
}): SetPlaceholder[] {
  let workIndex = 0;
  let previous: SetPlaceholder | undefined;
  return input.sets.map((set) => {
    if (set.warmup === true) return {};
    const placeholder = setPlaceholders({ ...input, setIndex: workIndex, previous });
    workIndex += 1;
    previous = compact({
      chargeKg: set.chargeKg ?? placeholder.chargeKg,
      reps: set.reps ?? placeholder.reps,
      durationSeconds: set.durationSeconds ?? placeholder.durationSeconds,
    });
    return placeholder;
  });
}
