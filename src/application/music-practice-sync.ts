import {
  mergeMusicComposition,
  musicCompositionToWire,
  wireToMusicComposition,
  type MusicComposition,
} from "@/domain/music-composition";
import { djSetToWire, mergeDjSet, wireToDjSet, type DjSet } from "@/domain/dj-set";
import {
  mergePracticeInstrument,
  practiceInstrumentToWire,
  wireToPracticeInstrument,
  type PracticeInstrument,
} from "@/domain/practice-instrument";
import {
  mergePracticeExercise,
  practiceExerciseToWire,
  wireToPracticeExercise,
  type PracticeExercise,
} from "@/domain/practice-exercise";
import {
  mergePracticePlan,
  practicePlanToWire,
  wireToPracticePlan,
  type PracticePlan,
} from "@/domain/practice-plan";
import {
  mergePracticeLog,
  practiceLogToWire,
  wireToPracticeLog,
  type PracticeLog,
} from "@/domain/practice-log";
import {
  learningPieceToWire,
  mergeLearningPiece,
  wireToLearningPiece,
  type LearningPiece,
} from "@/domain/learning-piece";
import {
  compositionSessionToWire,
  mergeCompositionSession,
  wireToCompositionSession,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import type { MusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import type { MusicPracticeCompositionRepository } from "@/application/ports/music-practice-composition-repository";
import type { MusicPracticeDjSetRepository } from "@/application/ports/music-practice-dj-set-repository";
import type { MusicPracticeInstrumentRepository } from "@/application/ports/music-practice-instrument-repository";
import type { MusicPracticeExerciseRepository } from "@/application/ports/music-practice-exercise-repository";
import type { MusicPracticePlanRepository } from "@/application/ports/music-practice-plan-repository";
import type { MusicPracticeLogRepository } from "@/application/ports/music-practice-log-repository";
import type { MusicPracticeLearningPieceRepository } from "@/application/ports/music-practice-learning-piece-repository";
import type { MusicPracticeSyncPayload } from "@/application/ports/music-practice-remote-store";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
  type SyncedWire,
} from "@/application/sync/remote-rows";

export type { MusicPracticeSyncPayload };

export type MusicPracticeSyncApplyDeps = {
  compositions: MusicPracticeCompositionRepository & RemoteRowStore<MusicComposition>;
  djSets: MusicPracticeDjSetRepository & RemoteRowStore<DjSet>;
  instruments: MusicPracticeInstrumentRepository & RemoteRowStore<PracticeInstrument>;
  exercises: MusicPracticeExerciseRepository & RemoteRowStore<PracticeExercise>;
  plans: MusicPracticePlanRepository & RemoteRowStore<PracticePlan>;
  logs: MusicPracticeLogRepository & RemoteRowStore<PracticeLog>;
  learningPieces: MusicPracticeLearningPieceRepository & RemoteRowStore<LearningPiece>;
  compositionSessions: MusicPracticeCompositionSessionRepository &
    RemoteRowStore<CompositionSession>;
};

export type MusicPracticeSyncApply = {
  /**
   * Writes server rows locally. A row edited here since it was last pushed keeps those edits:
   * it is merged field by field with the server row and stays queued for the next push.
   */
  applyRemote(payload: MusicPracticeSyncPayload): Promise<void>;
  /**
   * Writes the push answer and dequeues the rows the server now holds in full. A row edited
   * again while the push was on the wire is merged with the answer and stays queued.
   */
  applyPushed(sent: MusicPracticeSyncPayload, answer: MusicPracticeSyncPayload): Promise<void>;
  collectPushPayload(): Promise<MusicPracticeSyncPayload>;
};

function table<T, W extends SyncedWire>(
  store: RemoteRowStore<T> & { get(id: string): Promise<T | undefined> },
  codec: Pick<SyncedTable<T, W>, "toWire" | "fromWire" | "merge">,
): SyncedTable<T, W> {
  return {
    get: (id) => store.get(id),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve),
    ...codec,
  };
}

export function createMusicPracticeSyncApply(
  deps: MusicPracticeSyncApplyDeps,
): MusicPracticeSyncApply {
  const tables = {
    compositions: table(deps.compositions, {
      toWire: (row) => musicCompositionToWire(row),
      fromWire: wireToMusicComposition,
      merge: mergeMusicComposition,
    }),
    djSets: table(deps.djSets, {
      toWire: (row) => djSetToWire(row),
      fromWire: wireToDjSet,
      merge: mergeDjSet,
    }),
    instruments: table(deps.instruments, {
      toWire: (row) => practiceInstrumentToWire(row),
      fromWire: wireToPracticeInstrument,
      merge: mergePracticeInstrument,
    }),
    exercises: table(deps.exercises, {
      toWire: (row) => practiceExerciseToWire(row),
      fromWire: wireToPracticeExercise,
      merge: mergePracticeExercise,
    }),
    plans: table(deps.plans, {
      toWire: (row) => practicePlanToWire(row),
      fromWire: wireToPracticePlan,
      merge: mergePracticePlan,
    }),
    logs: table(deps.logs, {
      toWire: (row) => practiceLogToWire(row),
      fromWire: wireToPracticeLog,
      merge: mergePracticeLog,
    }),
    learningPieces: table(deps.learningPieces, {
      toWire: (row) => learningPieceToWire(row),
      fromWire: wireToLearningPiece,
      merge: mergeLearningPiece,
    }),
    compositionSessions: table(deps.compositionSessions, {
      toWire: (row) => compositionSessionToWire(row),
      fromWire: wireToCompositionSession,
      merge: mergeCompositionSession,
    }),
  };

  return {
    async applyRemote(payload) {
      await applyRemoteRows(tables.compositions, payload.compositions);
      await applyRemoteRows(tables.djSets, payload.djSets);
      await applyRemoteRows(tables.instruments, payload.instruments);
      await applyRemoteRows(tables.exercises, payload.exercises);
      await applyRemoteRows(tables.plans, payload.plans);
      await applyRemoteRows(tables.logs, payload.logs);
      await applyRemoteRows(tables.learningPieces, payload.learningPieces);
      // A pre-022 server sends no sessions.
      await applyRemoteRows(tables.compositionSessions, payload.compositionSessions ?? []);
    },

    async applyPushed(sent, answer) {
      await applyPushedRows(tables.compositions, sent.compositions, answer.compositions);
      await applyPushedRows(tables.djSets, sent.djSets, answer.djSets);
      await applyPushedRows(tables.instruments, sent.instruments, answer.instruments);
      await applyPushedRows(tables.exercises, sent.exercises, answer.exercises);
      await applyPushedRows(tables.plans, sent.plans, answer.plans);
      await applyPushedRows(tables.logs, sent.logs, answer.logs);
      await applyPushedRows(tables.learningPieces, sent.learningPieces, answer.learningPieces);
      await applyPushedRows(
        tables.compositionSessions,
        sent.compositionSessions ?? [],
        answer.compositionSessions ?? [],
      );
    },

    async collectPushPayload() {
      const [
        compositions,
        djSets,
        instruments,
        exercises,
        plans,
        logs,
        learningPieces,
        compositionSessions,
      ] = await Promise.all([
        collectQueuedRows(tables.compositions, () => deps.compositions.outbox()),
        collectQueuedRows(tables.djSets, () => deps.djSets.outbox()),
        collectQueuedRows(tables.instruments, () => deps.instruments.outbox()),
        collectQueuedRows(tables.exercises, () => deps.exercises.outbox()),
        collectQueuedRows(tables.plans, () => deps.plans.outbox()),
        collectQueuedRows(tables.logs, () => deps.logs.outbox()),
        collectQueuedRows(tables.learningPieces, () => deps.learningPieces.outbox()),
        collectQueuedRows(tables.compositionSessions, () => deps.compositionSessions.outbox()),
      ]);
      return {
        compositions,
        djSets,
        instruments,
        exercises,
        plans,
        logs,
        learningPieces,
        compositionSessions,
      };
    },
  };
}
