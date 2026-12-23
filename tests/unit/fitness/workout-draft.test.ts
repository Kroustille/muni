import { describe, expect, it } from "vitest";

import { createWorkoutDraft } from "@/application/fitness/workout-draft";
import { mergeExercises, withNotesOf } from "@/domain/fitness/exercise-identity";
import { addSet, removeSet } from "@/domain/fitness/workout-edits";
import type { LoggedExercise } from "@/domain/fitness/workout-log";

import { doneSet, loggedExercise } from "./fixtures";

/** 028 T2896: the page's own copy of the exercises never costs a set, nor a note. */

const bench = loggedExercise({ exerciseId: "bench", nameFrSnapshot: "Développé", note: "Lent" });
const squat = loggedExercise({ exerciseId: "squat", nameFrSnapshot: "Squat", sets: [doneSet()] });
const start = [bench, squat];
const noted = (note: string): LoggedExercise[] => [{ ...bench, note }, squat];

/** The device: writes as `updateLoggedExercises` does. */
function device(stored: LoggedExercise[]) {
  const on = { row: stored, down: false };
  const write = async (mine: LoggedExercise[], from: LoggedExercise[]) => {
    if (on.down) throw new Error("disk");
    on.row = mergeExercises({ from, mine, row: on.row });
  };
  return { on, write };
}

describe("the draft of a workout's exercises", () => {
  it("a note edited where it is read, then its « Annuler », survive « Modifier » then « OK »", async () => {
    const { on, write } = device(noted("Coudes serrés"));
    const draft = createWorkoutDraft(null);
    // « Modifier » right after the note was saved, then « Annuler » of the note.
    draft.open(on.row);
    draft.edit((all) => addSet(all, 1));
    on.row = withNotesOf(on.row, start);
    draft.followNotes(on.row);
    expect(draft.exercises![0]!.note).toBe("Lent");
    await draft.save(write);
    expect(on.row).toEqual(addSet(start, 1));
  });

  it("a note changed elsewhere stays, whether the page heard of it or not", async () => {
    for (const heard of [true, false]) {
      const { on, write } = device(start);
      const draft = createWorkoutDraft(start);
      draft.edit((all) => addSet(all, 0));
      on.row = noted("Ailleurs");
      if (heard) draft.followNotes(on.row);
      await draft.save(write);
      expect(on.row).toEqual(addSet(noted("Ailleurs"), 0));
    }
  });

  it("a set taken back after it was written goes from the device too", async () => {
    const { on, write } = device(start);
    const draft = createWorkoutDraft(start);
    draft.edit((all) => addSet(all, 1));
    await draft.save(write);
    draft.edit((all) => removeSet(all, { exercise: 1, set: 1 }).exercises);
    await draft.save(write);
    expect(on.row).toEqual(start);
  });

  it("stays unsaved when the write fails, or when a set is typed meanwhile", async () => {
    const { on, write } = device(start);
    const draft = createWorkoutDraft(start);
    expect(draft.unsaved).toBe(false);
    draft.edit((all) => addSet(all, 1));
    on.down = true;
    await expect(draft.save(write)).rejects.toThrow("disk");
    expect(draft.unsaved).toBe(true);
    on.down = false;
    const saving = draft.save(write);
    draft.edit((all) => addSet(all, 1));
    await saving;
    expect(draft.unsaved).toBe(true);
    await draft.save(write);
    expect(draft.unsaved).toBe(false);
    expect(on.row).toEqual(addSet(addSet(start, 1), 1));
  });

  it("brings back what was removed after « OK », never after « Modifier » was given up", () => {
    const draft = createWorkoutDraft(null);
    expect(draft.edit((all) => addSet(all, 0))).toBe(false);
    draft.open(start);
    const kept = draft.removal();
    draft.close();
    expect([draft.exercises, draft.unsaved, kept.stands()]).toEqual([null, false, true]);
    draft.open(start);
    const dropped = draft.removal();
    draft.close({ givenUp: true });
    expect(dropped.stands()).toBe(false);
  });

  it("follows the notes of the row without looking unsaved", () => {
    const draft = createWorkoutDraft(start);
    draft.followNotes(noted("Ailleurs"));
    expect(draft.unsaved).toBe(false);
    expect(draft.edit((all) => all)).toBe(false);
  });
});
