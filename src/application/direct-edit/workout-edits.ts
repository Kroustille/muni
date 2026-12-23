import type { DayNoteField } from "@/domain/fitness/exercise-identity";

import type { FieldEdit } from "./types";

/** What a workout's page writes where it is read (028): its title, and « Note du jour ». */
export type WorkoutFieldEdit = Extract<FieldEdit, { owner: { kind: "workout" } }>;

export const workoutTitleEdit = (id: string, title: string): WorkoutFieldEdit => ({
  owner: { kind: "workout", id },
  change: () => ({ title }),
});

/** The exercise is named, never counted: another device may have changed the order. */
export const dayNoteEdit = (
  id: string,
  field: DayNoteField,
  note: string | null,
): WorkoutFieldEdit => ({
  owner: { kind: "workout", id },
  change: () => ({ [field]: note }),
});
