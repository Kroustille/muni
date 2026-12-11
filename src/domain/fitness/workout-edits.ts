import { TARGET_LIMITS, type ExerciseTarget } from "./exercise-target";
import type { SetPlaceholder } from "./set-placeholders";
import type { LoggedExercise, SetRow } from "./workout-log";

/**
 * Pure edits of a workout's exercises (019 FR-005, FR-023, FR-027, FR-029). The editor applies
 * them to its local state at once, and the use case applies the same edit to the stored row.
 */
export type SetPosition = { exercise: number; set: number };

export type RemovedSet = { exerciseIndex: number; setIndex: number; set: SetRow };
export type RemovedExercise = { index: number; exercise: LoggedExercise };

function withExercise(
  exercises: LoggedExercise[],
  index: number,
  edit: (exercise: LoggedExercise) => LoggedExercise,
): LoggedExercise[] {
  const exercise = exercises[index];
  if (exercise === undefined) return exercises;
  return exercises.map((current, i) => (i === index ? edit(exercise) : current));
}

function withSet(
  exercises: LoggedExercise[],
  at: SetPosition,
  edit: (set: SetRow) => SetRow,
): LoggedExercise[] {
  return withExercise(exercises, at.exercise, (exercise) => {
    const set = exercise.sets[at.set];
    if (set === undefined) return exercise;
    return { ...exercise, sets: exercise.sets.map((s, i) => (i === at.set ? edit(set) : s)) };
  });
}

/** The placeholders in the fields left empty. */
export function withPlaceholders(set: SetRow, placeholder: SetPlaceholder): SetRow {
  const filled: SetRow = { ...set };
  if (filled.chargeKg === undefined && placeholder.chargeKg !== undefined) {
    filled.chargeKg = placeholder.chargeKg;
  }
  if (filled.reps === undefined && placeholder.reps !== undefined) filled.reps = placeholder.reps;
  if (filled.durationSeconds === undefined && placeholder.durationSeconds !== undefined) {
    filled.durationSeconds = placeholder.durationSeconds;
  }
  return filled;
}

/** ✓: the placeholders fill the empty fields and the set is done. ✓ again: undone, values kept. */
export function toggleSetDone(
  exercises: LoggedExercise[],
  at: SetPosition,
  placeholder: SetPlaceholder,
): LoggedExercise[] {
  return withSet(exercises, at, (set) =>
    set.done === true
      ? { ...set, done: false }
      : { ...withPlaceholders(set, placeholder), done: true },
  );
}

const MEASURE_KEY = {
  reps: "reps",
  charge: "chargeKg",
  seconds: "durationSeconds",
  duration: "durationSeconds",
} as const;

/**
 * A value typed in a set (FR-023): reps, a weight or a duration marks it done, with the
 * placeholders it showed in its other empty fields; RPE, a note or an emptied field do not.
 */
export function typeInSet(
  exercises: LoggedExercise[],
  at: SetPosition,
  next: SetRow,
  field: string,
  placeholder: SetPlaceholder,
): LoggedExercise[] {
  const key = MEASURE_KEY[field as keyof typeof MEASURE_KEY];
  if (key === undefined || next[key] === undefined) return replaceSet(exercises, at, next);
  return replaceSet(exercises, at, withPlaceholders(next, placeholder), { markDone: true });
}

/** A typed value replaces the set; reps, a weight or a duration also mark it done (FR-023). */
export function replaceSet(
  exercises: LoggedExercise[],
  at: SetPosition,
  next: SetRow,
  options: { markDone?: boolean } = {},
): LoggedExercise[] {
  return withSet(exercises, at, () => (options.markDone === true ? { ...next, done: true } : next));
}

/** « + Série »: an empty row; its placeholders are the previous set's values. */
export function addSet(exercises: LoggedExercise[], exerciseIndex: number): LoggedExercise[] {
  return withExercise(exercises, exerciseIndex, (exercise) => ({
    ...exercise,
    sets: [...exercise.sets, {}],
  }));
}

export function removeSet(
  exercises: LoggedExercise[],
  at: SetPosition,
): { exercises: LoggedExercise[]; removed: RemovedSet | null } {
  const set = exercises[at.exercise]?.sets[at.set];
  if (set === undefined) return { exercises, removed: null };
  return {
    exercises: withExercise(exercises, at.exercise, (exercise) => ({
      ...exercise,
      sets: exercise.sets.filter((_, i) => i !== at.set),
    })),
    removed: { exerciseIndex: at.exercise, setIndex: at.set, set },
  };
}

/** Undo of `removeSet`: back at its place (or last, when the list got shorter). */
export function restoreSet(exercises: LoggedExercise[], removed: RemovedSet): LoggedExercise[] {
  return withExercise(exercises, removed.exerciseIndex, (exercise) => {
    const sets = [...exercise.sets];
    sets.splice(Math.min(removed.setIndex, sets.length), 0, removed.set);
    return { ...exercise, sets };
  });
}

export function setSetWarmup(
  exercises: LoggedExercise[],
  at: SetPosition,
  warmup: boolean,
): LoggedExercise[] {
  return withSet(exercises, at, (set) => {
    const next: SetRow = { ...set };
    if (warmup) next.warmup = true;
    else delete next.warmup;
    return next;
  });
}

export function removeExercise(
  exercises: LoggedExercise[],
  index: number,
): { exercises: LoggedExercise[]; removed: RemovedExercise | null } {
  const exercise = exercises[index];
  if (exercise === undefined) return { exercises, removed: null };
  return { exercises: exercises.filter((_, i) => i !== index), removed: { index, exercise } };
}

export function restoreExercise(
  exercises: LoggedExercise[],
  removed: RemovedExercise,
): LoggedExercise[] {
  const next = [...exercises];
  next.splice(Math.min(removed.index, next.length), 0, removed.exercise);
  return next;
}

/** « Monter » (−1) / « Descendre » (+1); nothing past either end. */
export function moveExercise(
  exercises: LoggedExercise[],
  index: number,
  direction: -1 | 1,
): LoggedExercise[] {
  const target = index + direction;
  if (exercises[index] === undefined || exercises[target] === undefined) return exercises;
  const next = [...exercises];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** The day's note (FR-029): trimmed, at most 500 characters, removed when blank. */
export function setExerciseNote(
  exercises: LoggedExercise[],
  index: number,
  note: string,
): LoggedExercise[] {
  return withExercise(exercises, index, (exercise) => {
    const next: LoggedExercise = { ...exercise };
    const trimmed = note.trim().slice(0, TARGET_LIMITS.noteMax);
    if (trimmed.length === 0) delete next.note;
    else next.note = trimmed;
    return next;
  });
}

/** « Modifier l'objectif » during a workout, or a suggestion applied: the snapshot changes. */
export function setExerciseSnapshot(
  exercises: LoggedExercise[],
  index: number,
  target: ExerciseTarget,
): LoggedExercise[] {
  return withExercise(exercises, index, (exercise) => ({ ...exercise, target }));
}
