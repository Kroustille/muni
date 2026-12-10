import { beforeEach, describe, expect, it } from "vitest";

import { createPracticeExerciseUseCases } from "@/application/music-practice/exercise";
import { createPracticeLogUseCases } from "@/application/music-practice/practice-log";
import type { MetaStore } from "@/application/ports/item-repository";
import type { MusicPracticeExerciseRepository } from "@/application/ports/music-practice-exercise-repository";
import type { MusicPracticeLearningPieceRepository } from "@/application/ports/music-practice-learning-piece-repository";
import type { MusicPracticeLogRepository } from "@/application/ports/music-practice-log-repository";
import { compareHlc } from "@/domain/clock";
import type { LearningPiece } from "@/domain/learning-piece";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeLog } from "@/domain/practice-log";
import { buildPracticeExercise } from "./fixtures";

/** Same contract as the IndexedDB repository: `list` returns live rows only. */
function memoryRepo<T extends { id: string; deletedAt: string | null }>() {
  const store = new Map<string, T>();
  return {
    get: (id: string) => Promise.resolve(store.get(id)),
    list: () => Promise.resolve([...store.values()].filter((row) => row.deletedAt === null)),
    upsert: (row: T) => {
      store.set(row.id, row);
      return Promise.resolve(row);
    },
    subscribe: () => () => {},
    outbox: () => Promise.resolve([...store.keys()]),
    clearOutbox: () => Promise.resolve(),
    all: () => [...store.values()],
    live: () => [...store.values()].filter((row) => row.deletedAt === null),
  };
}

const meta: MetaStore = { get: async () => undefined, set: async () => {} };
const EXERCISE = "44444444-4444-4444-8444-000000000001";
const OTHER_EXERCISE = "44444444-4444-4444-8444-000000000002";
const GUITAR = "33333333-3333-4333-8333-000000000001";
const PIANO = "33333333-3333-4333-8333-000000000002";
const PIECE = "88888888-8888-4888-8888-000000000001";
const TODAY = "2026-06-15";

describe("« Pratiqué aujourd'hui » on an exercise", () => {
  let logs: ReturnType<typeof memoryRepo<PracticeLog>>;
  let pieces: ReturnType<typeof memoryRepo<LearningPiece>>;
  let idCounter: number;
  let clock: number;
  let useCases: ReturnType<typeof createPracticeLogUseCases>;

  beforeEach(() => {
    logs = memoryRepo<PracticeLog>();
    pieces = memoryRepo<LearningPiece>();
    idCounter = 0;
    clock = new Date(`${TODAY}T10:00:00.000Z`).getTime();
    useCases = createPracticeLogUseCases({
      logs: logs as MusicPracticeLogRepository,
      learningPieces: pieces as MusicPracticeLearningPieceRepository,
      meta,
      idGenerator: {
        newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`,
      },
      now: () => (clock += 1000),
    });
  });

  it("records today's practice as a plain session: no duration, rating or notes", async () => {
    const result = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });

    expect(result.kind).toBe("recorded");
    expect(logs.live()).toHaveLength(1);
    expect(result.log).toMatchObject({
      practicedAt: TODAY,
      practiceKind: "structured",
      instrumentId: GUITAR,
      exerciseIds: [EXERCISE],
      learningPieceId: null,
      durationMinutes: null,
      notes: null,
      deletedAt: null,
    });
    expect(result.log.fieldsUpdatedAt.exerciseIds).toBeDefined();
  });

  it("does not count the same day twice", async () => {
    await useCases.markExercisePractised({ exerciseId: EXERCISE, instrumentId: GUITAR });
    const again = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });

    expect(again.kind).toBe("already");
    expect(logs.all()).toHaveLength(1);
    expect(logs.live()[0]!.exerciseIds).toEqual([EXERCISE]);
  });

  it("adds the exercise to the day's session for that instrument instead of a second log", async () => {
    await useCases.markExercisePractised({ exerciseId: OTHER_EXERCISE, instrumentId: GUITAR });
    const result = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });

    expect(result.kind).toBe("recorded");
    expect(logs.all()).toHaveLength(1);
    expect(logs.live()[0]!.exerciseIds).toEqual([OTHER_EXERCISE, EXERCISE]);
  });

  it("joins a session of today created by « Fait » in the plan", async () => {
    const planned = await useCases.markDoneToday({
      exerciseIds: [OTHER_EXERCISE],
      instrumentId: GUITAR,
    });
    const before = planned.fieldsUpdatedAt.exerciseIds!;

    await useCases.markExercisePractised({ exerciseId: EXERCISE, instrumentId: GUITAR });

    const joined = await logs.get(planned.id);
    expect(logs.all()).toHaveLength(1);
    expect(joined?.exerciseIds).toEqual([OTHER_EXERCISE, EXERCISE]);
    expect(compareHlc(joined!.fieldsUpdatedAt.exerciseIds!, before)).toBeGreaterThan(0);
  });

  it("sees an exercise already marked « Fait » today as practised", async () => {
    await useCases.markDoneToday({ exerciseIds: [EXERCISE], instrumentId: GUITAR });
    const result = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });
    expect(result.kind).toBe("already");
    expect(logs.all()).toHaveLength(1);
  });

  it("keeps one session per instrument and leaves repertoire sessions alone", async () => {
    await useCases.markDoneToday({ exerciseIds: [], learningPieceId: PIECE, instrumentId: GUITAR });
    await useCases.markExercisePractised({ exerciseId: OTHER_EXERCISE, instrumentId: PIANO });
    await useCases.markExercisePractised({ exerciseId: EXERCISE, instrumentId: GUITAR });

    expect(logs.live()).toHaveLength(3);
    const guitarSession = logs
      .live()
      .find((row) => row.instrumentId === GUITAR && row.learningPieceId === null);
    expect(guitarSession?.exerciseIds).toEqual([EXERCISE]);
  });

  it("undo removes the exercise and deletes the session it leaves empty", async () => {
    const { log } = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });
    await useCases.unmarkExercisePractised({ exerciseId: EXERCISE });

    const removed = await logs.get(log.id);
    expect(removed?.deletedAt).not.toBeNull();
    expect(removed?.fieldsUpdatedAt.deletedAt).toBeDefined();
    expect(logs.live()).toHaveLength(0);
  });

  it("undo keeps the session when other exercises remain in it", async () => {
    await useCases.markExercisePractised({ exerciseId: OTHER_EXERCISE, instrumentId: GUITAR });
    await useCases.markExercisePractised({ exerciseId: EXERCISE, instrumentId: GUITAR });
    await useCases.unmarkExercisePractised({ exerciseId: EXERCISE });

    expect(logs.live()).toHaveLength(1);
    expect(logs.live()[0]!.exerciseIds).toEqual([OTHER_EXERCISE]);
  });

  it("undo takes the exercise out of a repertoire session without deleting it", async () => {
    const piece = await useCases.markDoneToday({
      exerciseIds: [EXERCISE],
      learningPieceId: PIECE,
    });
    await useCases.unmarkExercisePractised({ exerciseId: EXERCISE });

    const kept = await logs.get(piece.id);
    expect(kept?.deletedAt).toBeNull();
    expect(kept?.exerciseIds).toEqual([]);
  });

  it("a second tap after undo records the day again, still once", async () => {
    await useCases.markExercisePractised({ exerciseId: EXERCISE, instrumentId: GUITAR });
    await useCases.unmarkExercisePractised({ exerciseId: EXERCISE });
    const again = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: GUITAR,
    });

    expect(again.kind).toBe("recorded");
    expect(logs.live()).toHaveLength(1);
    expect(logs.live()[0]!.exerciseIds).toEqual([EXERCISE]);
  });

  it("records a past day and refuses a future one", async () => {
    const yesterday = await useCases.markExercisePractised({
      exerciseId: EXERCISE,
      instrumentId: null,
      date: "2026-06-14",
    });
    expect(yesterday.log.practicedAt).toBe("2026-06-14");

    await expect(
      useCases.markExercisePractised({
        exerciseId: EXERCISE,
        instrumentId: null,
        date: "2026-06-16",
      }),
    ).rejects.toThrow("date cannot be in the future");

    await useCases.unmarkExercisePractised({ exerciseId: EXERCISE, date: "2026-06-14" });
    expect(logs.live()).toHaveLength(0);
  });

  it("undo on a day without practice changes nothing", async () => {
    await useCases.markExercisePractised({ exerciseId: OTHER_EXERCISE, instrumentId: null });
    const changed = await useCases.unmarkExercisePractised({ exerciseId: EXERCISE });
    expect(changed).toEqual([]);
    expect(logs.live()[0]!.exerciseIds).toEqual([OTHER_EXERCISE]);
  });
});

describe("editing an exercise", () => {
  it("stamps each changed field so the edit wins a later merge", async () => {
    const exercises = memoryRepo<PracticeExercise>();
    let clock = new Date(`${TODAY}T10:00:00.000Z`).getTime();
    const uc = createPracticeExerciseUseCases({
      exercises: exercises as MusicPracticeExerciseRepository,
      meta,
      idGenerator: { newId: () => EXERCISE },
      now: () => (clock += 1000),
    });
    const created = await uc.createQuick({ title: "Impro sur la gamme de la mineur" });

    const edited = await uc.updateExercise(created.id, {
      instrumentId: GUITAR,
      notes: "  Positions 5 et 8  ",
    });

    expect(edited.instrumentId).toBe(GUITAR);
    expect(edited.notes).toBe("Positions 5 et 8");
    expect(edited.title).toBe("Impro sur la gamme de la mineur");
    expect(edited.fieldsUpdatedAt.instrumentId).toBeDefined();
    expect(edited.fieldsUpdatedAt.notes).toBeDefined();
    expect(edited.fieldsUpdatedAt.title).toBe(created.fieldsUpdatedAt.title);

    const cleared = await uc.updateExercise(created.id, { notes: "   " });
    expect(cleared.notes).toBeNull();
  });

  it("refuses an empty title and a missing exercise", async () => {
    const exercises = memoryRepo<PracticeExercise>();
    await exercises.upsert(buildPracticeExercise({ id: EXERCISE }));
    const uc = createPracticeExerciseUseCases({
      exercises: exercises as MusicPracticeExerciseRepository,
      meta,
      idGenerator: { newId: () => EXERCISE },
      now: () => Date.now(),
    });
    await expect(uc.updateExercise(EXERCISE, { title: "  " })).rejects.toThrow();
    await expect(uc.updateExercise(OTHER_EXERCISE, { notes: "x" })).rejects.toThrow(
      "exercise not found",
    );
  });
});
