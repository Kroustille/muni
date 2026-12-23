import { describe, expect, it } from "vitest";

import {
  createFitnessWorkoutUseCases,
  type FitnessWorkoutUseCases,
} from "@/application/fitness/workout";
import { dayNoteField, exerciseNames } from "@/domain/fitness/exercise-identity";
import type { FitnessWorkoutLog, LoggedExercise } from "@/domain/fitness/workout-log";

import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { doneSet, loggedExercise, workoutLog } from "./fixtures";

/**
 * 028 T2892, T2896: every write on a stored workout is computed on the row as it is now, in the
 * transaction that queues it. `meanwhile` runs between the first read and the write.
 */
function world(log: FitnessWorkoutLog) {
  const workouts = memorySyncedStore<FitnessWorkoutLog>();
  workouts.rows.set(log.id, log);
  const meta = new Map<string, unknown>();
  let meanwhile: (() => void) | null = null;
  let clock = Date.parse("2026-12-23T10:00:00.000Z");
  const nothing = { get: async () => undefined, list: async () => [] };
  const uc = createFitnessWorkoutUseCases({
    workouts: { ...workouts, getInProgress: async () => undefined },
    templates: nothing as never,
    scheduled: nothing as never,
    skips: nothing as never,
    settings: nothing as never,
    catalog: nothing as never,
    meta: {
      get: async (key: string) => meta.get(key) as never,
      set: async (key: string, value: unknown) => {
        meta.set(key, value);
        if (key !== "hlcState") return;
        meanwhile?.();
        meanwhile = null;
      },
    },
    idGenerator: { newId: () => "00000000-0000-4000-8000-000000000001" },
    now: () => (clock += 1000),
    titles: { freeWorkout: "Séance libre", untitled: "Séance" },
  });
  return {
    uc,
    workouts,
    row: () => workouts.rows.get(log.id)!,
    /** What a sync, or another tab, writes while this one is on its way. */
    during(change: Partial<FitnessWorkoutLog>) {
      meanwhile = () =>
        void workouts.rows.set(log.id, { ...workouts.rows.get(log.id)!, ...change });
    },
  };
}

const bench = loggedExercise({ exerciseId: "bench", nameFrSnapshot: "Développé", note: "Lent" });
const squat = loggedExercise({ exerciseId: "squat", nameFrSnapshot: "Squat" });
const [benchName, squatName] = exerciseNames([bench, squat]);
const at = { exercise: 1, set: 0 };
const finished = () => workoutLog({ loggedExercises: [bench, squat] });
const live = () => workoutLog({ status: "in_progress", completedAt: null });

const setWrites: [string, (uc: FitnessWorkoutUseCases, id: string) => Promise<unknown>][] = [
  ["updateLoggedExercises", (uc, id) => uc.updateLoggedExercises(id, [squat])],
  ["editLoggedExercises", (uc, id) => uc.editLoggedExercises(id, (all) => all.slice(1))],
  ["toggleDone", (uc, id) => uc.toggleDone(id, at, {})],
  ["addSet", (uc, id) => uc.addSet(id, 0)],
  ["deleteSet", (uc, id) => uc.deleteSet(id, at)],
  ["setWarmup", (uc, id) => uc.setWarmup(id, at, true)],
  ["setExerciseNote", (uc, id) => uc.setExerciseNote(id, 1, "Dos droit")],
  ["removeExercise", (uc, id) => uc.removeExercise(id, 0)],
  ["moveExercise", (uc, id) => uc.moveExercise(id, 0, 1)],
  ["updateRecovery", (uc, id) => uc.updateRecovery(id, { sleep: 4 })],
  ["deleteWorkout", (uc, id) => uc.deleteWorkout(id)],
  [
    "correctWorkout",
    (uc, id) => uc.correctWorkout(id, { exercises: [squat], from: [bench, squat] }),
  ],
  [
    "editWorkout, a note",
    (uc, id) => uc.editWorkout(id, () => ({ [dayNoteField(squatName!)]: "a" })),
  ],
];

describe("a write keeps what another one wrote meanwhile", () => {
  it.each(setWrites)("%s keeps the title saved on the way", async (_name, write) => {
    const { uc, row, during, workouts } = world(finished());
    const before = row();
    during({ title: "Renommée", fieldsUpdatedAt: { ...before.fieldsUpdatedAt, title: "9-0-z" } });
    await write(uc, before.id);
    expect(row().title).toBe("Renommée");
    expect(row().fieldsUpdatedAt.title).toBe("9-0-z");
    expect(row()).not.toEqual({ ...before, title: "Renommée" });
    expect([...workouts.queued]).toEqual([before.id]);
  });

  it.each([
    ["completeWorkout", (uc: FitnessWorkoutUseCases, id: string) => uc.completeWorkout(id)],
    ["abandonWorkout", (uc: FitnessWorkoutUseCases, id: string) => uc.abandonWorkout(id)],
    [
      "editWorkout, the title",
      (uc: FitnessWorkoutUseCases, id: string) => uc.editWorkout(id, () => ({ title: "Jambes" })),
    ],
  ])("%s keeps the sets written on the way", async (_name, write) => {
    const { uc, row, during } = world(live());
    const loggedExercises = [{ ...squat, sets: [doneSet({ reps: 3 })] }];
    during({ loggedExercises });
    await write(uc, row().id);
    expect(row().loggedExercises).toEqual(loggedExercises);
  });
});

describe("updateLoggedExercises and correctWorkout", () => {
  it("keep a note written elsewhere since the page read the exercises", async () => {
    const { uc, row, during } = world(finished());
    const from = [bench, squat];
    const mine = [{ ...bench, sets: [doneSet({ reps: 5 })] }, squat];
    during({ loggedExercises: [{ ...bench, note: "Coudes serrés" }, squat] });
    await uc.updateLoggedExercises(row().id, mine, { from });
    expect(row().loggedExercises).toEqual([{ ...mine[0], note: "Coudes serrés" }, squat]);
  });

  it("write nothing, not even a stamp, when nothing changed", async () => {
    const { uc, row, workouts } = world(finished());
    const before = row();
    await uc.updateLoggedExercises(before.id, structuredClone(before.loggedExercises));
    await uc.correctWorkout(before.id, {
      exercises: before.loggedExercises,
      from: before.loggedExercises,
      calendarDate: before.calendarDate,
    });
    expect(row()).toBe(before);
    expect(workouts.queued.size).toBe(0);
  });

  it("« OK » writes the sets and the day at once, each with its stamp; a bad day writes nothing", async () => {
    const { uc, row } = world(finished());
    const before = row();
    const mine = [bench, { ...squat, sets: [doneSet({ reps: 5 })] }];
    const correction = { exercises: mine, from: [bench, squat] };
    await expect(
      uc.correctWorkout(before.id, { ...correction, calendarDate: "2026-02-31" }),
    ).rejects.toThrow("INVALID_DATE");
    expect(row()).toBe(before);
    await uc.correctWorkout(before.id, { ...correction, calendarDate: "2026-11-30" });
    expect(row()).toMatchObject({ calendarDate: "2026-11-30", loggedExercises: mine });
    const { loggedExercises, calendarDate, title } = row().fieldsUpdatedAt;
    expect(loggedExercises).toBe(calendarDate);
    expect(title).toBe(before.fieldsUpdatedAt.title);
  });
});

describe("editWorkout: the title and the notes, where they are read", () => {
  const note = (name: string | undefined) => dayNoteField(name!);

  it("shows the title and one note per exercise, null without one", async () => {
    const { uc, row } = world(finished());
    let seen: unknown;
    await uc.editWorkout(row().id, (current) => {
      seen = current;
      return {};
    });
    expect(seen).toEqual({
      deletedAt: null,
      title: "Haut du corps",
      [note(benchName)]: "Lent",
      [note(squatName)]: null,
    });
  });

  it("stores what « Renommer » and « Note du jour » stored", async () => {
    const { uc, row } = world(finished());
    const { id, fieldsUpdatedAt } = row();
    const { before, after } = await uc.editWorkout(id, () => ({ title: "  Jambes " }));
    expect([before.title, after.title]).toEqual(["Haut du corps", "Jambes"]);
    expect(row().title).toBe("Jambes");
    expect(row().fieldsUpdatedAt.title).not.toBe(fieldsUpdatedAt.title);
    expect(row().fieldsUpdatedAt.loggedExercises).toBe(fieldsUpdatedAt.loggedExercises);
    await uc.editWorkout(id, () => ({ [note(squatName)]: " Dos droit\n" }));
    expect(row().loggedExercises).toEqual([bench, { ...squat, note: "Dos droit" }]);
    await uc.editWorkout(id, () => ({ [note(benchName)]: null }));
    expect(row().loggedExercises[0]).not.toHaveProperty("note");
  });

  it("follows its exercise when the order changed on another device", async () => {
    const { uc, row, during } = world(finished());
    during({ loggedExercises: [squat, bench] as LoggedExercise[] });
    await uc.editWorkout(row().id, () => ({ [note(benchName)]: "Coudes serrés" }));
    expect(row().loggedExercises).toEqual([squat, { ...bench, note: "Coudes serrés" }]);
  });

  it("refuses a blank or long title, a long note, an exercise that went; a deleted workout", async () => {
    const { uc, row, workouts } = world(finished());
    const before = row();
    const { id } = before;
    const refused = (patch: Record<string, string | null>) =>
      expect(uc.editWorkout(id, () => patch)).rejects.toThrow();
    await refused({ title: "  " });
    await refused({ title: "a".repeat(201) });
    await refused({ [note(squatName)]: "a".repeat(501) });
    await refused({ [note("row#0")]: "Tirer" });
    expect(row()).toBe(before);
    workouts.rows.set(id, { ...before, deletedAt: "2026-12-23T10:00:00.000Z" });
    await refused({ title: "Jambes" });
  });
});
