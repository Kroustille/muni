import { withNotesOf } from "@/domain/fitness/exercise-identity";
import type { LoggedExercise } from "@/domain/fitness/workout-log";

/**
 * The exercises being logged or corrected on a workout's page (019, 028 T2896): what is on screen,
 * and what this page last read or wrote, so that a write can tell its own changes from those of
 * another device. Kept out of React: typing, a write and « Annuler » follow each other faster than
 * the renders.
 */
export type WorkoutDraft = {
  /** Null while the page only reads. */
  readonly exercises: LoggedExercise[] | null;
  /** Something on screen isn't on the device yet. */
  readonly unsaved: boolean;
  open(stored: LoggedExercise[]): void;
  /** `givenUp`: what was removed meanwhile is no longer to be brought back. */
  close(options?: { givenUp: boolean }): void;
  /** False when nothing changed. */
  edit(change: (exercises: LoggedExercise[]) => LoggedExercise[]): boolean;
  /** The notes aren't edited here during « Modifier »: those of the row show. */
  followNotes(stored: LoggedExercise[]): void;
  /** Writes what is on screen now. When it fails, it stays unsaved. */
  save<T>(write: (exercises: LoggedExercise[], from: LoggedExercise[]) => Promise<T>): Promise<T>;
  /** For « Annuler »: whether what it brings back was removed for good. */
  removal(): { stands(): boolean };
};

export function createWorkoutDraft(initial: LoggedExercise[] | null): WorkoutDraft {
  let exercises = initial;
  let written = initial ?? [];
  let turn = 0;
  return {
    get exercises() {
      return exercises;
    },
    get unsaved() {
      return exercises !== null && exercises !== written;
    },
    open(stored) {
      exercises = stored;
      written = stored;
    },
    close({ givenUp } = { givenUp: false }) {
      exercises = null;
      if (givenUp) turn += 1;
    },
    edit(change) {
      if (exercises === null) return false;
      const next = change(exercises);
      if (next === exercises) return false;
      exercises = next;
      return true;
    },
    followNotes(stored) {
      if (exercises === null) return;
      const clean = exercises === written;
      written = withNotesOf(written, stored);
      exercises = clean ? written : withNotesOf(exercises, stored);
    },
    async save(write) {
      const mine = exercises ?? written;
      const result = await write(mine, written);
      written = mine;
      return result;
    },
    removal() {
      const during = turn;
      return { stands: () => turn === during };
    },
  };
}
