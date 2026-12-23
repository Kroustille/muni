import {
  dayNoteField,
  dayNoteName,
  exerciseNames,
  withDayNote,
  type DayNoteField,
} from "@/domain/fitness/exercise-identity";
import { TARGET_LIMITS } from "@/domain/fitness/exercise-target";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

export const WORKOUT_TITLE_MAX = 200;

/** What a workout's page edits in place (028): its title, and one note per exercise. */
export type WorkoutTexts = {
  deletedAt: string | null;
  title: string;
  [note: DayNoteField]: string | null;
};

/** What it doesn't name stays. A blank note is removed. */
export type WorkoutTextsPatch = { title?: string; [note: DayNoteField]: string | null };

export function workoutTexts({
  deletedAt,
  title,
  loggedExercises,
}: FitnessWorkoutLog): WorkoutTexts {
  const names = exerciseNames(loggedExercises);
  return {
    deletedAt,
    title,
    ...Object.fromEntries(
      loggedExercises.map(({ note }, index) => [dayNoteField(names[index]!), note ?? null]),
    ),
  };
}

/**
 * The fields of the row a patch writes. Nothing is cut: what is blank or too long is refused, and
 * so is the note of an exercise removed meanwhile.
 */
export function textFields(
  current: FitnessWorkoutLog,
  { title, ...notes }: WorkoutTextsPatch,
): Partial<Pick<FitnessWorkoutLog, "title" | "loggedExercises">> {
  const cleanTitle = title?.trim();
  if (cleanTitle === "" || (cleanTitle?.length ?? 0) > WORKOUT_TITLE_MAX) {
    throw new Error("INVALID_TITLE");
  }
  let { loggedExercises } = current;
  for (const [field, value] of Object.entries(notes)) {
    const name = dayNoteName(field);
    if (name === null) throw new Error("UNKNOWN_FIELD");
    const note = value?.trim() || null;
    if ((note?.length ?? 0) > TARGET_LIMITS.noteMax) throw new Error("INVALID_NOTE");
    const noted = withDayNote(loggedExercises, name, note);
    if (noted === null) throw new Error("exercise not found");
    loggedExercises = noted;
  }
  return { ...(cleanTitle === undefined ? {} : { title: cleanTitle }), loggedExercises };
}
