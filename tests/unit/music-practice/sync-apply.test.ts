import { describe, expect, it } from "vitest";

import { createMusicPracticeSyncApply } from "@/application/music-practice-sync";
import { musicCompositionToWire } from "@/domain/music-composition";
import { djSetToWire } from "@/domain/dj-set";
import { practiceInstrumentToWire } from "@/domain/practice-instrument";
import { practiceExerciseToWire } from "@/domain/practice-exercise";
import { practicePlanToWire } from "@/domain/practice-plan";
import { practiceLogToWire } from "@/domain/practice-log";
import { learningPieceToWire } from "@/domain/learning-piece";
import {
  buildDjSet,
  buildLearningPiece,
  buildMusicComposition,
  buildPracticeExercise,
  buildPracticeInstrument,
  buildPracticeLog,
  buildPracticePlan,
} from "./fixtures";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import {
  compositionSessionToWire,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { buildSession, hlcAt } from "./fixtures";

function memoryRepo<T extends { id: string }>() {
  return memorySyncedStore<T>();
}

describe("music practice sync apply", () => {
  it("collects outbox and applies remote payload", async () => {
    type CompositionRow = ReturnType<typeof buildMusicComposition>;
    const compositions = memoryRepo<CompositionRow>();
    const djSets = memoryRepo();
    const instruments = memoryRepo();
    const exercises = memoryRepo();
    const plans = memoryRepo();
    const logs = memoryRepo();
    const learningPieces = memoryRepo();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: djSets as never,
      instruments: instruments as never,
      exercises: exercises as never,
      plans: plans as never,
      logs: logs as never,
      learningPieces: learningPieces as never,
      compositionSessions: memoryRepo() as never,
    });

    const row = buildMusicComposition({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
    await compositions.upsert(row, { enqueue: true });
    const payload = await sync.collectPushPayload();
    expect(payload.compositions).toHaveLength(1);

    await sync.applyRemote({
      compositions: [musicCompositionToWire({ ...row, title: "Remote title" })],
      djSets: [djSetToWire(buildDjSet({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }))],
      instruments: [
        practiceInstrumentToWire(
          buildPracticeInstrument({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }),
        ),
      ],
      exercises: [
        practiceExerciseToWire(
          buildPracticeExercise({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff" }),
        ),
      ],
      plans: [
        practicePlanToWire(buildPracticePlan({ id: "10101010-1010-4101-8101-010101010101" })),
      ],
      logs: [practiceLogToWire(buildPracticeLog({ id: "20202020-2020-4202-8202-020202020202" }))],
      learningPieces: [
        learningPieceToWire(buildLearningPiece({ id: "30303030-3030-4303-8303-030303030303" })),
      ],
      compositionSessions: [],
    });
    expect((await compositions.get(row.id))?.title).toBe("Remote title");
    expect(await djSets.get("dddddddd-dddd-4ddd-8ddd-dddddddddddd")).toBeDefined();
    // The server row holds every local field: the composition leaves the outbox.
    expect(await compositions.outbox()).toEqual([]);
  });

  it("collects only rows still present in repositories", async () => {
    type CompositionRow = ReturnType<typeof buildMusicComposition>;
    const compositions = memoryRepo<CompositionRow>();
    const sync = createMusicPracticeSyncApply({
      compositions: compositions as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: memoryRepo() as never,
    });
    const row = buildMusicComposition({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" });
    await compositions.upsert(row, { enqueue: true });
    compositions.get = async () => undefined;
    const payload = await sync.collectPushPayload();
    expect(payload.compositions).toEqual([]);
  });

  it("the eighth table: collected, applied from remote, acknowledged (022)", async () => {
    const sessions = memoryRepo<CompositionSession>();
    const sync = createMusicPracticeSyncApply({
      compositions: memoryRepo() as never,
      djSets: memoryRepo() as never,
      instruments: memoryRepo() as never,
      exercises: memoryRepo() as never,
      plans: memoryRepo() as never,
      logs: memoryRepo() as never,
      learningPieces: memoryRepo() as never,
      compositionSessions: sessions as never,
    });
    const local = buildSession("ended") as CompositionSession;
    await sessions.upsert(local);
    const payload = await sync.collectPushPayload();
    expect(payload.compositionSessions.map((wire) => wire.id)).toEqual([local.id]);

    // The server answers the row it stored: acknowledged, the outbox empties.
    await sync.applyPushed(
      { ...payload },
      {
        ...payload,
        compositionSessions: [compositionSessionToWire(local, "2026-12-10T19:00:02.000Z")],
      },
    );
    expect(await sessions.outbox()).toEqual([]);

    // A remote change of the note merges per field into the stored row.
    const remote: CompositionSession = {
      ...local,
      note: "Écrit ailleurs",
      fieldsUpdatedAt: { ...local.fieldsUpdatedAt, note: hlcAt("2026-12-11T08:00:00.000Z") },
    };
    await sync.applyRemote({
      compositions: [],
      djSets: [],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
      compositionSessions: [compositionSessionToWire(remote, "2026-12-11T08:00:01.000Z")],
    });
    expect((await sessions.get(local.id))?.note).toBe("Écrit ailleurs");
    expect(await sessions.outbox()).toEqual([]);

    // A pre-022 server sends no sessions at all: nothing breaks.
    await sync.applyRemote({
      compositions: [],
      djSets: [],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    } as never);
  });
});
