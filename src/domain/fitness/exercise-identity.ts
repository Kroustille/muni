import { sameValue } from "@/domain/same-value";

import type { LoggedExercise } from "./workout-log";

/**
 * Which exercise is which, in two versions of the same workout (028 T2896). An exercise has no id
 * of its own: it is named by the séance row it came from, else by its catalog id and its rank among
 * those of the same id. Its place says nothing: another device may have changed the order.
 */

const familyOf = ({ templateExerciseKey, exerciseId }: LoggedExercise): string =>
  templateExerciseKey ?? exerciseId;

/** One name per exercise, in the order of the list. */
export function exerciseNames(exercises: readonly LoggedExercise[]): string[] {
  const seen = new Map<string, number>();
  return exercises.map((exercise) => {
    const family = familyOf(exercise);
    const rank = seen.get(family) ?? 0;
    seen.set(family, rank + 1);
    return `${family}#${rank}`;
  });
}

const DAY_NOTE = "dayNote:";
export type DayNoteField = `${typeof DAY_NOTE}${string}`;

/** « Note du jour » of an exercise, as a field of the workout's page. */
export const dayNoteField = (name: string): DayNoteField => `${DAY_NOTE}${name}`;
export const dayNoteName = (field: string): string | null =>
  field.startsWith(DAY_NOTE) ? field.slice(DAY_NOTE.length) : null;

function withNote(exercise: LoggedExercise, note: string | undefined): LoggedExercise {
  if (exercise.note === note) return exercise;
  const next = { ...exercise };
  if (note === undefined) delete next.note;
  else next.note = note;
  return next;
}

/** The note of the exercise with this name; null when it isn't there any more. */
export function withDayNote(
  exercises: LoggedExercise[],
  name: string,
  note: string | null,
): LoggedExercise[] | null {
  const at = exerciseNames(exercises).indexOf(name);
  if (at === -1) return null;
  return exercises.map((exercise, index) =>
    index === at ? withNote(exercise, note ?? undefined) : exercise,
  );
}

const byName = (exercises: readonly LoggedExercise[]): Map<string, LoggedExercise> => {
  const names = exerciseNames(exercises);
  return new Map(exercises.map((exercise, index) => [names[index]!, exercise]));
};

/** With one of its namesakes gone or added, a rank may name another exercise. */
function sameNumberIn(
  exercise: LoggedExercise,
  lists: readonly (readonly LoggedExercise[])[],
): boolean {
  const family = familyOf(exercise);
  const counts = lists.map((list) => list.filter((other) => familyOf(other) === family).length);
  return counts.every((count) => count === counts[0]);
}

/** The exercises on screen with the notes of the row. The same list when they were the same. */
export function withNotesOf(exercises: LoggedExercise[], row: LoggedExercise[]): LoggedExercise[] {
  const names = exerciseNames(exercises);
  const stored = byName(row);
  const next = exercises.map((exercise, index) => {
    const now = stored.get(names[index]!);
    return now !== undefined && sameNumberIn(exercise, [exercises, row])
      ? withNote(exercise, now.note)
      : exercise;
  });
  return next.every((exercise, index) => exercise === exercises[index]) ? exercises : next;
}

/**
 * What a screen holds, written on the row as it is now. `from`: what the screen started from, or
 * last wrote. An exercise untouched here is the row's; one changed here is the screen's, with the
 * row's note unless the note changed here too. One added elsewhere stays, and so does every one on
 * screen: no set is ever dropped.
 */
export function mergeExercises({
  from,
  mine,
  row,
}: {
  from: LoggedExercise[];
  mine: LoggedExercise[];
  row: LoggedExercise[];
}): LoggedExercise[] {
  if (sameValue(from, row)) return mine;
  const names = exerciseNames(mine);
  const [started, here, stored] = [byName(from), byName(mine), byName(row)];
  const kept = mine.map((exercise, index) => {
    const was = started.get(names[index]!);
    const now = stored.get(names[index]!);
    if (was === undefined || now === undefined || !sameNumberIn(exercise, [from, mine, row]))
      return exercise;
    if (sameValue(exercise, was)) return now;
    return exercise.note === was.note ? withNote(exercise, now.note) : exercise;
  });
  const added = [...stored].filter(
    ([name, exercise]) => !started.has(name) && !sameValue(here.get(name), exercise),
  );
  return [...kept, ...added.map(([, exercise]) => exercise)];
}
