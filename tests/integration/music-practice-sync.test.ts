import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresMusicPracticeCompositionRepository } from "@/adapters/postgres/music-practice-composition-repository";
import { createPostgresMusicPracticeDjSetRepository } from "@/adapters/postgres/music-practice-dj-set-repository";
import { createPostgresMusicPracticeInstrumentRepository } from "@/adapters/postgres/music-practice-instrument-repository";
import { createPostgresMusicPracticeExerciseRepository } from "@/adapters/postgres/music-practice-exercise-repository";
import { createPostgresMusicPracticePlanRepository } from "@/adapters/postgres/music-practice-plan-repository";
import { createPostgresMusicPracticeLogRepository } from "@/adapters/postgres/music-practice-log-repository";
import { createPostgresMusicPracticeLearningPieceRepository } from "@/adapters/postgres/music-practice-learning-piece-repository";
import { createPostgresMusicPracticeCompositionSessionRepository } from "@/adapters/postgres/music-practice-composition-session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { mergeDjSet, djSetToWire, djSetWireSchema } from "@/domain/dj-set";
import { createMusicPracticeSyncService } from "@/application/server/music-practice-sync-service";
import { compositionTrackingDefaults, musicCompositionToWire } from "@/domain/music-composition";
import { dayLogId } from "@/domain/music-practice/exercise-practice";
import { exerciseStampKey, type PracticeLogWire } from "@/domain/practice-log";
import { buildDjSet } from "../unit/music-practice/fixtures";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

const NOW = new Date("2026-01-01T12:00:00.000Z");

let testDb: TestDatabase | undefined;
let userId: string;

describe("music practice sync", () => {
  beforeAll(async () => {
    testDb = await createTestDatabase();
    const users = createPostgresUserRepository(testDb.db);
    userId = (
      await users.create({
        id: "10000000-0000-4000-8000-000000000088",
        email: "music-practice-sync@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
  });

  afterAll(async () => {
    await testDb?.destroy();
  });

  it("pushes and pulls composition", async () => {
    if (testDb === undefined) return;
    const sync = createMusicPracticeSyncService({
      compositions: createPostgresMusicPracticeCompositionRepository(testDb.db),
      djSets: createPostgresMusicPracticeDjSetRepository(testDb.db),
      instruments: createPostgresMusicPracticeInstrumentRepository(testDb.db),
      exercises: createPostgresMusicPracticeExerciseRepository(testDb.db),
      plans: createPostgresMusicPracticePlanRepository(testDb.db),
      logs: createPostgresMusicPracticeLogRepository(testDb.db),
      learningPieces: createPostgresMusicPracticeLearningPieceRepository(testDb.db),
      compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(testDb.db),
      now: () => NOW,
    });

    const wire = musicCompositionToWire({
      id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      title: "Ambient sketch",
      status: "idea",
      startedAt: null,
      finishedAt: null,
      lastWorkedAt: null,
      genreStyle: null,
      tempoBpm: null,
      mood: null,
      notes: null,
      externalUrl: null,
      sessionNotes: [],
      linkedTrackIds: null,
      deletedAt: null,
      ...compositionTrackingDefaults(),
      fieldsUpdatedAt: { title: "2026-01-01T12:00:00.000Z-0-dev" },
    });

    await sync.push(userId, {
      compositions: [wire],
      djSets: [],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    });
    const pulled = await sync.pull(userId, null, 100);
    expect(pulled.compositions.some((c) => c.id === wire.id)).toBe(true);
  });

  it("merges dj set fields with LWW on concurrent push", async () => {
    if (testDb === undefined) return;
    const sync = createMusicPracticeSyncService({
      compositions: createPostgresMusicPracticeCompositionRepository(testDb.db),
      djSets: createPostgresMusicPracticeDjSetRepository(testDb.db),
      instruments: createPostgresMusicPracticeInstrumentRepository(testDb.db),
      exercises: createPostgresMusicPracticeExerciseRepository(testDb.db),
      plans: createPostgresMusicPracticePlanRepository(testDb.db),
      logs: createPostgresMusicPracticeLogRepository(testDb.db),
      learningPieces: createPostgresMusicPracticeLearningPieceRepository(testDb.db),
      compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(testDb.db),
      now: () => NOW,
    });

    const base = buildDjSet({
      id: "bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      title: "Original title",
      setlist: [{ sortOrder: 0, text: "Line A" }],
    });
    const baseWire = djSetToWire(base);
    expect(djSetWireSchema.safeParse(baseWire).success).toBe(true);
    await sync.push(userId, {
      compositions: [],
      djSets: [baseWire],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    });

    const titleEdit = {
      ...baseWire,
      title: "Remote title",
      fields_updated_at: {
        ...baseWire.fields_updated_at,
        title: "2026-01-02T12:00:00.000Z-1-dev",
      },
    };
    const notesEdit = {
      ...baseWire,
      notes: "Set notes from device B",
      fields_updated_at: {
        ...baseWire.fields_updated_at,
        notes: "2026-01-02T12:00:00.000Z-2-dev",
      },
    };

    await sync.push(userId, {
      compositions: [],
      djSets: [titleEdit],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    });
    await sync.push(userId, {
      compositions: [],
      djSets: [notesEdit],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    });

    const pulled = await sync.pull(userId, null, 100);
    const merged = pulled.djSets.find((row) => row.id === base.id);
    expect(merged).toBeDefined();
    expect(merged?.title).toBe("Remote title");
    expect(merged?.notes).toBe("Set notes from device B");
    expect(mergeDjSet(titleEdit, notesEdit).title).toBe("Remote title");
  });

  it("keeps both devices' exercises on one day log pushed with the same derived id", async () => {
    if (testDb === undefined) return;
    const sync = createMusicPracticeSyncService({
      compositions: createPostgresMusicPracticeCompositionRepository(testDb.db),
      djSets: createPostgresMusicPracticeDjSetRepository(testDb.db),
      instruments: createPostgresMusicPracticeInstrumentRepository(testDb.db),
      exercises: createPostgresMusicPracticeExerciseRepository(testDb.db),
      plans: createPostgresMusicPracticePlanRepository(testDb.db),
      logs: createPostgresMusicPracticeLogRepository(testDb.db),
      learningPieces: createPostgresMusicPracticeLearningPieceRepository(testDb.db),
      compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(testDb.db),
      now: () => NOW,
    });
    const id = await dayLogId("2025-12-31", null);
    const impro = "44444444-4444-4444-8444-000000000001";
    const arpeges = "44444444-4444-4444-8444-000000000002";
    const tap = (exerciseId: string, stamp: string): PracticeLogWire => ({
      id,
      practiced_at: "2025-12-31",
      practice_kind: "structured",
      instrument_id: null,
      exercise_ids: [exerciseId],
      learning_piece_id: null,
      duration_minutes: null,
      notes: null,
      deleted_at: null,
      fields_updated_at: {
        practiced_at: stamp,
        exercise_ids: stamp,
        deleted_at: stamp,
        [exerciseStampKey(exerciseId)]: stamp,
      },
      server_updated_at: null,
    });
    const empty = {
      compositions: [],
      djSets: [],
      instruments: [],
      exercises: [],
      plans: [],
      learningPieces: [],
    };

    await sync.push(userId, {
      ...empty,
      logs: [tap(impro, `${Date.UTC(2025, 11, 31, 8)}-0-phone`)],
    });
    await sync.push(userId, {
      ...empty,
      logs: [tap(arpeges, `${Date.UTC(2025, 11, 31, 9)}-0-desk`)],
    });

    const pulled = await sync.pull(userId, null, 100);
    const day = pulled.logs.filter((row) => row.id === id);
    expect(day).toHaveLength(1);
    expect([...day[0]!.exercise_ids].sort()).toEqual([impro, arpeges]);
    expect(day[0]!.fields_updated_at[exerciseStampKey(impro)]).toBeDefined();
  });
});
