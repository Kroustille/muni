import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMusicPracticeExerciseRepository } from "@/adapters/indexeddb/music-practice-exercise-repository";
import { createIndexedDbMusicPracticeLogRepository } from "@/adapters/indexeddb/music-practice-log-repository";
import { createPracticeExerciseUseCases } from "@/application/music-practice/exercise";
import { EXERCISE_NOTES_MAX, EXERCISE_TITLE_MAX } from "@/domain/practice-exercise";
import { buildPracticeExercise, buildPracticeInstrument, buildPracticeLog } from "./fixtures";

const OTHER = "44444444-4444-4444-8444-000000000002";
const PIANO = buildPracticeInstrument().id;
let counter = 0;

/** The use cases over the real IndexedDB stores: the change, its outbox and the logs together. */
async function world() {
  const db = await openMuniDb(`exercise-direct-edit-${(counter += 1)}`);
  const exercises = createIndexedDbMusicPracticeExerciseRepository(db);
  const logs = createIndexedDbMusicPracticeLogRepository(db);
  let clock = Date.parse("2026-12-23T10:00:00.000Z");
  const useCases = createPracticeExerciseUseCases({
    exercises,
    meta: { get: async () => undefined, set: async () => {} },
    idGenerator: { newId: () => "00000000-0000-4000-8000-000000000001" },
    now: () => (clock += 1_000),
  });
  const exercise = buildPracticeExercise({ title: "Arpèges" });
  await exercises.upsert(exercise, { enqueue: false });
  return { exercises, logs, useCases, exercise };
}

describe("a music exercise edited where it is read (028)", () => {
  it("writes and stamps the changed field alone, and queues it", async () => {
    const { exercises, useCases, exercise } = await world();
    const { before, after } = await useCases.editExercise(exercise.id, () => ({
      title: "Arpèges",
      instrumentId: PIANO,
    }));
    expect(before).toEqual(exercise);
    expect(after).toMatchObject({ title: "Arpèges", instrumentId: PIANO });
    expect(after.fieldsUpdatedAt.title).toBe(exercise.fieldsUpdatedAt.title);
    expect(Object.keys(after.fieldsUpdatedAt).sort()).toEqual(["instrumentId", "title"]);
    expect(await exercises.get(exercise.id)).toEqual(after);
    expect(await exercises.outbox()).toEqual([exercise.id]);
  });

  it("writes, queues and tells nothing when the value is the one it has", async () => {
    const { exercises, useCases, exercise } = await world();
    let told = 0;
    useCases.subscribeExercises(() => (told += 1));
    const { before, after } = await useCases.editExercise(exercise.id, () => ({
      title: " Arpèges ",
      notes: "  ",
    }));
    expect(after).toBe(before);
    expect(await exercises.outbox()).toEqual([]);
    expect(told).toBe(0);
    await useCases.editExercise(exercise.id, () => ({ notes: "Lentement" }));
    expect(told).toBe(1);
  });

  it("keeps two changes started together", async () => {
    const { exercises, useCases, exercise } = await world();
    await Promise.all([
      useCases.editExercise(exercise.id, () => ({ title: "Arpèges mineurs" })),
      useCases.editExercise(exercise.id, () => ({ notes: "À 80" })),
      exercises.update(exercise.id, (current) => ({ ...current, instrumentId: PIANO })),
    ]);
    expect(await exercises.get(exercise.id)).toMatchObject({
      title: "Arpèges mineurs",
      notes: "À 80",
      instrumentId: PIANO,
    });
  });

  it("refuses an empty title, texts too long, and a deleted or unknown exercise", async () => {
    const { exercises, useCases, exercise } = await world();
    const edit = (patch: Parameters<typeof useCases.editExercise>[1]) =>
      useCases.editExercise(exercise.id, patch);
    await expect(edit(() => ({ title: " " }))).rejects.toThrow();
    await expect(edit(() => ({ title: "a".repeat(EXERCISE_TITLE_MAX + 1) }))).rejects.toThrow();
    await expect(edit(() => ({ notes: "a".repeat(EXERCISE_NOTES_MAX + 1) }))).rejects.toThrow();
    expect(await exercises.get(exercise.id)).toEqual(exercise);
    await expect(useCases.editExercise(OTHER, () => ({ notes: "x" }))).rejects.toThrow();
    await expect(useCases.restoreExercise(OTHER)).rejects.toThrow();

    const deleted = await useCases.deleteExercise(exercise.id);
    expect((await useCases.deleteExercise(exercise.id)).deletedAt).toBe(deleted.deletedAt);
    await expect(edit(() => ({ notes: "x" }))).rejects.toThrow("exercise not found");
    expect((await useCases.restoreExercise(exercise.id)).deletedAt).toBeNull();
  });

  it("a new title takes the notes of its days along, with their outbox; other days don't move", async () => {
    const { exercises, logs, useCases, exercise } = await world();
    await exercises.upsert(buildPracticeExercise({ id: OTHER, title: "Gammes" }), {
      enqueue: false,
    });
    const id = (n: number) => `77777777-7777-4777-8777-00000000000${n}`;
    const rows = [
      buildPracticeLog({
        id: id(1),
        exerciseIds: [exercise.id, OTHER],
        notes: "Arpèges : à 90\nGammes : à 60",
      }),
      buildPracticeLog({ id: id(2), exerciseIds: [exercise.id] }),
      buildPracticeLog({ id: id(3), exerciseIds: [OTHER], notes: "Arpèges : au parc" }),
    ];
    for (const row of rows) await logs.upsert(row, { enqueue: false });

    await useCases.editExercise(exercise.id, () => ({ notes: "Lentement" }));
    expect(await logs.outbox()).toEqual([]);

    const { after } = await useCases.editExercise(exercise.id, () => ({ title: "Accords" }));
    const renamed = (await logs.get(id(1)))!;
    expect(renamed).toEqual({
      ...rows[0],
      notes: "Accords : à 90\nGammes : à 60",
      fieldsUpdatedAt: { ...rows[0]!.fieldsUpdatedAt, notes: after.fieldsUpdatedAt.title },
    });
    expect([await logs.get(id(2)), await logs.get(id(3))]).toEqual(rows.slice(1));
    expect(await logs.outbox()).toEqual([id(1)]);

    await useCases.editExercise(exercise.id, () => ({ title: "Arpèges" }));
    expect((await logs.get(id(1)))!.notes).toBe(rows[0]!.notes);
  });
});
