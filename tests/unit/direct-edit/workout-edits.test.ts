import { describe, expect, it } from "vitest";

import { recoverUnfinishedTexts } from "@/application/direct-edit/recover-unfinished";
import { textFingerprint, textRulesOf } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError, type OwnerRef } from "@/application/direct-edit/types";
import { dayNoteEdit, workoutTitleEdit } from "@/application/direct-edit/workout-edits";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { dayNoteField, exerciseNames } from "@/domain/fitness/exercise-identity";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

import { doneSet, loggedExercise, workoutLog } from "../fitness/fixtures";
import { editWorld } from "./fixtures";

/** 028 T2896: a workout's title and its notes of the day, changed where they are read. */

const bench = loggedExercise({ exerciseId: "bench", nameFrSnapshot: "Développé", note: "Lent" });
const squat = loggedExercise({ exerciseId: "squat", nameFrSnapshot: "Squat" });
const [ofBench, ofSquat] = exerciseNames([bench, squat]).map(dayNoteField);

function setup(more: Partial<FitnessWorkoutLog> = {}) {
  const world = editWorld();
  const log = { ...workoutLog({ loggedExercises: [bench, squat] }), ...more };
  world.workoutStore.rows.set(log.id, log);
  const owner = { kind: "workout", id: log.id } satisfies OwnerRef;
  const row = () => world.workoutStore.rows.get(log.id)!;
  const content = () => ({ ...row(), fieldsUpdatedAt: {} });
  return { ...world, log, owner, row, content, was: { ...log, fieldsUpdatedAt: {} } };
}

describe("a workout edited in its page", () => {
  it("writes the title or one note, and « Annuler » puts the row back without celebrating", async () => {
    const { edits, log, owner, row, content, was, quiet } = setup();
    const title = await edits.apply(workoutTitleEdit(log.id, "Jambes"));
    expect(row().title).toBe("Jambes");
    const added = await edits.apply(dayNoteEdit(log.id, ofSquat!, "Dos droit"));
    expect(added).toEqual({
      before: { [ofSquat!]: null },
      undo: [{ kind: "fields", owner, values: { [ofSquat!]: null } }],
    });
    const removed = await edits.apply(dayNoteEdit(log.id, ofBench!, null));
    expect(row().loggedExercises).toEqual([
      { ...bench, note: undefined },
      { ...squat, note: "Dos droit" },
    ]);
    expect(quiet.now).toBe(false);
    for (const { undo } of [title!, added!, removed!]) await edits.undo(undo);
    expect(content()).toEqual(was);
    expect(await edits.apply(dayNoteEdit(log.id, ofBench!, " Lent "))).toBeNull();
  });

  it("« Annuler » of a note keeps the sets corrected since, and follows its exercise", async () => {
    const { edits, log, row, workoutStore } = setup();
    const applied = await edits.apply(dayNoteEdit(log.id, ofBench!, "Coudes serrés"));
    const corrected = { ...squat, sets: [doneSet({ reps: 3 })] };
    workoutStore.rows.set(log.id, {
      ...row(),
      loggedExercises: [corrected, row().loggedExercises[0]!],
    });
    await edits.undo(applied!.undo);
    expect(row().loggedExercises).toEqual([corrected, bench]);
  });

  it("says when the workout went, and only fails when one exercise did", async () => {
    const { edits, log, owner, row, workoutStore } = setup();
    workoutStore.rows.set(log.id, { ...row(), loggedExercises: [bench] });
    const noted = edits.apply(dayNoteEdit(log.id, ofSquat!, "Dos droit"));
    await expect(noted).rejects.not.toBeInstanceOf(EditTargetGoneError);
    await edits.undo(await edits.remove(owner));
    expect(row().deletedAt).toBeNull();
    await edits.remove(owner);
    await expect(edits.apply(workoutTitleEdit(log.id, "Jambes"))).rejects.toBeInstanceOf(
      EditTargetGoneError,
    );
    expect(await edits.textOf({ owner, field: ofBench! })).toEqual({
      state: "deleted",
      text: "Lent",
    });
  });

  it("the words left by a crash go to their exercise's note", async () => {
    const { edits, owner, row } = setup();
    const copy = (field: string, text: string, from: string): UnfinishedText => ({
      owner,
      field,
      text,
      from: textFingerprint(from),
      tab: field,
      at: 1,
      refused: false,
    });
    const copies = [
      copy(ofBench!, "Plus lent", "Lent"),
      copy(ofSquat!, "Dos droit", "autre chose"),
      copy(dayNoteField("row#0"), "Tirer", ""),
    ];
    const dropped: string[] = [];
    const { offered } = await recoverUnfinishedTexts({
      edits,
      unfinished: {
        leftovers: async () => copies,
        drop: ({ field }: UnfinishedText) => void dropped.push(field),
      } as never,
    });
    expect(row().loggedExercises.map(({ note }) => note)).toEqual(["Plus lent", undefined]);
    expect(dropped).toEqual([ofBench]);
    expect(offered.map(({ text }) => text).sort()).toEqual(["Dos droit", "Tirer"]);
  });

  it("knows the limits of each: 200 for the title, 500 for a note", () => {
    expect(textRulesOf("workout", "title")).toEqual({ required: true, max: 200, lines: "one" });
    expect(textRulesOf("workout", ofBench!)).toEqual({ required: false, max: 500, lines: "many" });
    expect(textRulesOf("workout", "calendarDate")).toBeUndefined();
  });
});
