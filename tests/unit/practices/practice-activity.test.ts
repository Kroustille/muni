import { describe, expect, it } from "vitest";

import {
  fitnessActivity,
  latestDay,
  musicPracticeActivity,
  plantsActivity,
  readFitnessActivity,
  readMusicPracticeActivity,
  readPlantsActivity,
} from "@/application/practices/practice-activity";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { PracticeLog } from "@/domain/practice-log";
import { buildMusicComposition } from "../music-practice/fixtures";
import { buildPlant } from "../plants-garden/fixtures";

const TODAY = "2026-12-10";
const STAMP = "2026-01-01T12:00:00.000Z-0-dev";
const COMPOSITION_ID = "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f";
const OTHER_ID = "1c7a6d2f-7e1b-4d8f-8d66-2b3c4d5e6f70";

function compositionSession(overrides: Partial<CompositionSession> = {}): CompositionSession {
  return {
    id: "s-1",
    compositionId: COMPOSITION_ID,
    date: TODAY,
    startedAt: "2026-12-10T19:00:00.000Z",
    endedAt: null,
    durationMinutes: null,
    objective: null,
    objectiveReached: null,
    stage: null,
    approach: null,
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

function workout(overrides: Partial<FitnessWorkoutLog> = {}): FitnessWorkoutLog {
  return {
    id: "w-1",
    status: "completed",
    calendarDate: "2026-12-09",
    sessionTemplateId: null,
    scheduledSessionId: null,
    title: "Haut du corps",
    startedAt: "2026-12-09T18:00:00.000Z",
    completedAt: "2026-12-09T19:00:00.000Z",
    catalogVersion: 1,
    loggedExercises: [],
    recovery: null,
    deletedAt: null,
    fieldsUpdatedAt: { status: STAMP },
    ...overrides,
  };
}

function practiceLog(overrides: Partial<PracticeLog> = {}): PracticeLog {
  return {
    id: "l-1",
    practicedAt: "2026-12-07",
    practiceKind: "structured",
    instrumentId: null,
    exerciseIds: [],
    learningPieceId: null,
    durationMinutes: null,
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: { practicedAt: STAMP },
    ...overrides,
  };
}

describe("latestDay", () => {
  it("keeps the latest calendar day, never one after today", () => {
    expect(latestDay(["2026-11-02", null, "2026-12-01", "2026-11-30"], TODAY)).toBe("2026-12-01");
    expect(latestDay(["2026-12-24", "2026-12-03"], TODAY)).toBe("2026-12-03");
    expect(latestDay([null], TODAY)).toBeNull();
    expect(latestDay([], TODAY)).toBeNull();
  });
});

describe("Sport line", () => {
  it("offers to resume a workout in progress before anything else", () => {
    const activity = fitnessActivity(
      [workout(), workout({ id: "w-2", status: "in_progress", calendarDate: TODAY })],
      TODAY,
    );
    expect(activity).toEqual({ kind: "ongoing", id: "w-2" });
  });

  it("names the day of the last completed workout", () => {
    const activity = fitnessActivity(
      [
        workout({ id: "w-1", calendarDate: "2026-12-02" }),
        workout({ id: "w-2", calendarDate: "2026-12-09" }),
        workout({ id: "w-3", calendarDate: TODAY, status: "abandoned" }),
        workout({ id: "w-4", calendarDate: TODAY, deletedAt: "2026-12-10T08:00:00.000Z" }),
      ],
      TODAY,
    );
    expect(activity).toEqual({ kind: "last", date: "2026-12-09" });
  });

  it("ignores a deleted workout in progress", () => {
    const deleted = workout({ status: "in_progress", deletedAt: "2026-12-10T08:00:00.000Z" });
    expect(fitnessActivity([deleted], TODAY)).toEqual({ kind: "none" });
  });

  it("has nothing to say before the first workout", () => {
    expect(fitnessActivity([], TODAY)).toEqual({ kind: "none" });
  });

  it("reads the workouts from the device store", async () => {
    const reader = { listWorkouts: async () => [workout({ calendarDate: "2026-12-08" })] };
    await expect(readFitnessActivity(reader, TODAY)).resolves.toEqual({
      kind: "last",
      date: "2026-12-08",
    });
  });
});

describe("Musique line", () => {
  it("takes the latest of practice logs and composition sessions", () => {
    const activity = musicPracticeActivity(
      {
        logs: [practiceLog({ practicedAt: "2026-12-05" })],
        compositions: [buildMusicComposition({ lastWorkedAt: "2026-12-07" })],
      },
      TODAY,
    );
    expect(activity).toEqual({ kind: "last", date: "2026-12-07" });
  });

  it("skips deleted logs and compositions", () => {
    const activity = musicPracticeActivity(
      {
        logs: [
          practiceLog({ practicedAt: "2026-12-01" }),
          practiceLog({ id: "l-2", practicedAt: TODAY, deletedAt: "2026-12-10T09:00:00.000Z" }),
        ],
        compositions: [
          buildMusicComposition({ lastWorkedAt: TODAY, deletedAt: "2026-12-10T09:00:00.000Z" }),
        ],
      },
      TODAY,
    );
    expect(activity).toEqual({ kind: "last", date: "2026-12-01" });
  });

  it("has nothing to say before the first practice", () => {
    const activity = musicPracticeActivity(
      { logs: [], compositions: [buildMusicComposition()] },
      TODAY,
    );
    expect(activity).toEqual({ kind: "none" });
  });

  it("a running composition session is ongoing and leads to its composition (022)", () => {
    const composition = buildMusicComposition({ id: COMPOSITION_ID, lastWorkedAt: "2026-12-07" });
    const activity = musicPracticeActivity(
      {
        logs: [practiceLog({ practicedAt: "2026-12-09" })],
        compositions: [composition],
        sessions: [compositionSession({ compositionId: COMPOSITION_ID })],
      },
      TODAY,
    );
    expect(activity).toEqual({ kind: "ongoing", id: COMPOSITION_ID });
  });

  it("an ended, deleted or orphan session is not ongoing; the last day still follows lastWorkedAt and logs", () => {
    const composition = buildMusicComposition({ id: COMPOSITION_ID, lastWorkedAt: "2026-12-07" });
    const activity = musicPracticeActivity(
      {
        logs: [practiceLog({ practicedAt: "2026-12-05" })],
        compositions: [
          composition,
          buildMusicComposition({ id: OTHER_ID, deletedAt: "2026-12-10T09:00:00.000Z" }),
        ],
        sessions: [
          compositionSession({
            id: "s-ended",
            endedAt: "2026-12-09T21:00:00.000Z",
            durationMinutes: 60,
          }),
          compositionSession({ id: "s-deleted", deletedAt: "2026-12-10T08:00:00.000Z" }),
          compositionSession({ id: "s-orphan", compositionId: OTHER_ID }),
        ],
      },
      TODAY,
    );
    expect(activity).toEqual({ kind: "last", date: "2026-12-07" });
  });

  it("reads the running sessions from the device store", async () => {
    const readers = {
      logs: { listLogs: async () => [] },
      compositions: {
        listCompositions: async () => [buildMusicComposition({ id: COMPOSITION_ID })],
      },
      sessions: { listAllSessions: async () => [compositionSession()] },
    };
    await expect(readMusicPracticeActivity(readers, TODAY)).resolves.toEqual({
      kind: "ongoing",
      id: COMPOSITION_ID,
    });
  });

  it("reads logs and compositions from the device store", async () => {
    const readers = {
      logs: { listLogs: async () => [practiceLog({ practicedAt: "2026-12-09" })] },
      compositions: { listCompositions: async () => [] },
    };
    await expect(readMusicPracticeActivity(readers, TODAY)).resolves.toEqual({
      kind: "last",
      date: "2026-12-09",
    });
  });
});

describe("Plantes line", () => {
  const monstera = buildPlant({ id: "aaaaaaaa-0000-4000-8000-000000000001", title: "Monstera" });
  const ficus = buildPlant({ id: "aaaaaaaa-0000-4000-8000-000000000002", title: "Ficus" });

  it("names the day of the last watering across plants", () => {
    const lastWatered = new Map([
      [monstera.id, "2026-12-04"],
      [ficus.id, "2026-12-08"],
    ]);
    expect(plantsActivity([monstera, ficus], lastWatered, TODAY)).toEqual({
      kind: "last",
      date: "2026-12-08",
    });
  });

  it("counts the plants while no watering is noted", () => {
    const deleted = buildPlant({
      id: "aaaaaaaa-0000-4000-8000-000000000003",
      deletedAt: "2026-12-01T10:00:00.000Z",
    });
    expect(plantsActivity([monstera, ficus, deleted], new Map(), TODAY)).toEqual({
      kind: "count",
      count: 2,
    });
  });

  it("ignores the watering of a deleted plant", () => {
    const deleted = buildPlant({
      id: "aaaaaaaa-0000-4000-8000-000000000003",
      deletedAt: "2026-12-01T10:00:00.000Z",
    });
    const lastWatered = new Map([[deleted.id, TODAY]]);
    expect(plantsActivity([monstera, deleted], lastWatered, TODAY)).toEqual({
      kind: "count",
      count: 1,
    });
  });

  it("has nothing to say without plants", () => {
    expect(plantsActivity([], new Map(), TODAY)).toEqual({ kind: "none" });
  });

  it("reads plants and their last watering from the device store", async () => {
    const asked: string[] = [];
    const readers = {
      plants: { listPlants: async () => [monstera, ficus] },
      care: {
        lastWateredForPlant: async (id: string) => {
          asked.push(id);
          return id === ficus.id ? "2026-12-09" : null;
        },
      },
    };
    await expect(readPlantsActivity(readers, TODAY)).resolves.toEqual({
      kind: "last",
      date: "2026-12-09",
    });
    expect(asked.sort()).toEqual([monstera.id, ficus.id].sort());
  });
});
