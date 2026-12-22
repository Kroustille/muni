import {
  musicCompositionToWire,
  musicCompositionWireSchema,
  mergeMusicComposition,
  validateMusicComposition,
  wireToMusicComposition,
  type MusicComposition,
  type MusicCompositionWire,
} from "@/domain/music-composition";
import {
  djSetToWire,
  djSetWireSchema,
  mergeDjSet,
  validateDjSet,
  wireToDjSet,
  type DjSet,
  type DjSetWire,
} from "@/domain/dj-set";
import {
  practiceInstrumentToWire,
  practiceInstrumentWireSchema,
  mergePracticeInstrument,
  wireToPracticeInstrument,
  type PracticeInstrument,
  type PracticeInstrumentWire,
} from "@/domain/practice-instrument";
import {
  practiceExerciseToWire,
  practiceExerciseWireSchema,
  mergePracticeExercise,
  wireToPracticeExercise,
  type PracticeExercise,
  type PracticeExerciseWire,
} from "@/domain/practice-exercise";
import {
  practicePlanToWire,
  practicePlanWireSchema,
  mergePracticePlan,
  wireToPracticePlan,
  type PracticePlan,
  type PracticePlanWire,
} from "@/domain/practice-plan";
import {
  practiceLogToWire,
  practiceLogWireSchema,
  mergePracticeLog,
  wireToPracticeLog,
  type PracticeLog,
  type PracticeLogWire,
} from "@/domain/practice-log";
import {
  learningPieceToWire,
  learningPieceWireSchema,
  mergeLearningPiece,
  wireToLearningPiece,
  type LearningPiece,
  type LearningPieceWire,
} from "@/domain/learning-piece";
import {
  compositionSessionToWire,
  compositionSessionWireSchema,
  mergeCompositionSession,
  validateCompositionSession,
  wireToCompositionSession,
  type CompositionSession,
  type CompositionSessionWire,
} from "@/domain/music-practice/composition-session";
import { addDaysToDay, parisDayKey } from "@/domain/music-practice-dates";
import type { ServerMusicPracticeCompositionRepository } from "@/application/ports/music-practice-composition-repository";
import type { ServerMusicPracticeDjSetRepository } from "@/application/ports/music-practice-dj-set-repository";
import type { ServerMusicPracticeInstrumentRepository } from "@/application/ports/music-practice-instrument-repository";
import type { ServerMusicPracticeExerciseRepository } from "@/application/ports/music-practice-exercise-repository";
import type { ServerMusicPracticePlanRepository } from "@/application/ports/music-practice-plan-repository";
import type { ServerMusicPracticeLogRepository } from "@/application/ports/music-practice-log-repository";
import type { ServerMusicPracticeLearningPieceRepository } from "@/application/ports/music-practice-learning-piece-repository";
import type { ServerMusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import type { PushTransactions } from "@/application/ports/push-transactions";
import type {
  MusicPracticePullResult,
  MusicPracticeSyncPayload,
  ServerStamped,
} from "@/application/ports/music-practice-remote-store";
import { openPull, pullCursor, readStampedPage } from "./pull-cursor";
import { createServerClock } from "./server-clock";
import { SyncAuthError, SyncValidationError, type RowError } from "./sync-service";

/** A push body as the route reads it: any of the eight tables, each an array of raw rows. */
export type MusicPracticePushBody = Partial<Record<keyof MusicPracticeSyncPayload, unknown[]>>;

export type MusicPracticeSyncService = {
  /** Validates the body with the server's day, merges and stores it; answers the merged rows. */
  push(userId: string, body: MusicPracticePushBody): Promise<MusicPracticeSyncPayload>;
  /** Each table paged on its own; `hasMore` when one filled its page (022 release 1). */
  pull(
    userId: string,
    since: string | null,
    limit: number,
  ): Promise<MusicPracticePullResult & { hasMore: boolean }>;
};

type MusicPracticeSyncServiceDeps = {
  compositions: ServerMusicPracticeCompositionRepository;
  djSets: ServerMusicPracticeDjSetRepository;
  instruments: ServerMusicPracticeInstrumentRepository;
  exercises: ServerMusicPracticeExerciseRepository;
  plans: ServerMusicPracticePlanRepository;
  logs: ServerMusicPracticeLogRepository;
  learningPieces: ServerMusicPracticeLearningPieceRepository;
  compositionSessions: ServerMusicPracticeCompositionSessionRepository;
  now?: () => Date;
};

function assertUserId(userId: string): void {
  if (!userId) throw new SyncAuthError();
}

function formatZodIssues(error: { issues: { message: string }[] }): string {
  const messages = error.issues.map((issue) => issue.message).filter(Boolean);
  return messages.length > 0 ? messages.join("; ") : "validation failed";
}

function validateWireArray<T>(
  items: unknown[],
  label: string,
  schema: {
    safeParse: (
      v: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
): T[] {
  const rowErrors: RowError[] = [];
  const validated: T[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item === null || typeof item !== "object") {
      rowErrors.push({ index, message: `invalid ${label}` });
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : undefined;
    if (Object.prototype.hasOwnProperty.call(record, "user_id")) {
      rowErrors.push({ index, id, message: "user_id must not be present" });
      continue;
    }
    const parsed = schema.safeParse(item);
    if (!parsed.success) {
      rowErrors.push({ index, id, message: formatZodIssues(parsed.error) });
      continue;
    }
    validated.push(parsed.data);
  }
  if (rowErrors.length > 0) throw new SyncValidationError(rowErrors);
  return validated;
}

/**
 * The latest day the server accepts for a « not in the future » date (022 R6, contract § 1c): the
 * Europe/Paris day of `now` plus one day of tolerance, whatever the host's time zone. Clients keep
 * the strict check against their own Paris day.
 */
export function musicPracticeServerToday(now: Date): string {
  return addDaysToDay(parisDayKey(now), 1);
}

export function validatePushMusicPractice(
  body: MusicPracticePushBody,
  options: { today?: string } = {},
): MusicPracticeSyncPayload {
  const payload: MusicPracticeSyncPayload = {
    compositions: validateWireArray(
      body.compositions ?? [],
      "composition",
      musicCompositionWireSchema,
    ),
    djSets: validateWireArray(body.djSets ?? [], "djSet", djSetWireSchema),
    instruments: validateWireArray(
      body.instruments ?? [],
      "instrument",
      practiceInstrumentWireSchema,
    ),
    exercises: validateWireArray(body.exercises ?? [], "exercise", practiceExerciseWireSchema),
    plans: validateWireArray(body.plans ?? [], "plan", practicePlanWireSchema),
    logs: validateWireArray(body.logs ?? [], "log", practiceLogWireSchema),
    learningPieces: validateWireArray(
      body.learningPieces ?? [],
      "learningPiece",
      learningPieceWireSchema,
    ),
    compositionSessions: validateWireArray(
      body.compositionSessions ?? [],
      "compositionSession",
      compositionSessionWireSchema,
    ),
  };
  const today = options.today ?? musicPracticeServerToday(new Date());
  const domainErrors: RowError[] = [];
  payload.compositions.forEach((wire, index) => {
    const err = validateMusicComposition(wireToMusicComposition(wire), today);
    if (err !== null) domainErrors.push({ index, id: wire.id, message: err });
  });
  payload.djSets.forEach((wire, index) => {
    const err = validateDjSet(wireToDjSet(wire), today);
    if (err !== null) domainErrors.push({ index, id: wire.id, message: err });
  });
  payload.compositionSessions.forEach((wire, index) => {
    const err = validateCompositionSession(wireToCompositionSession(wire), today);
    if (err !== null) domainErrors.push({ index, id: wire.id, message: err });
  });
  if (domainErrors.length > 0) throw new SyncValidationError(domainErrors);
  return payload;
}

type SyncedServerWire = { id: string; server_updated_at?: string | null };

type ServerRepo<T, R> = PushTransactions<R> & {
  findByIds(userId: string, ids: string[]): Promise<T[]>;
  upsert(userId: string, row: T, serverTime?: string): Promise<T>;
  pullSince(userId: string, since: Date | null, limit: number): Promise<ServerStamped<T>[]>;
};

/** One server table as the push and the pull use it. */
type ServerTable<T, W extends SyncedServerWire, R extends ServerRepo<T, R>> = {
  repo: R;
  toWire(row: T, serverUpdatedAt?: string | null): W;
  fromWire(wire: W): T;
  merge(incoming: W, stored: W): W;
  /** Runs before a row is merged, in its transaction (`inner`): the single active plan. */
  beforeRow?(inner: R, userId: string, row: W, serverTime: () => string): Promise<void>;
  /** A rule the merged row must still meet (022 sessions); its message refuses the batch. */
  validateMerged?(merged: W): string | null;
};

/**
 * Merges each pushed row with the stored one, field by field, in one transaction per table. The
 * server time stored is the one answered, and each row takes its own (`serverTime`): a pull page
 * that ends on a time never leaves a row sharing it behind.
 */
async function pushTable<T, W extends SyncedServerWire, R extends ServerRepo<T, R>>(
  userId: string,
  table: ServerTable<T, W, R>,
  incoming: W[],
  serverTime: () => string,
): Promise<W[]> {
  if (incoming.length === 0) return [];
  return table.repo.transaction(userId, async (rows) => {
    const results: W[] = [];
    for (const row of incoming) {
      await table.beforeRow?.(rows, userId, row, serverTime);
      const existing = (await rows.findByIds(userId, [row.id]))[0];
      let merged: W;
      if (existing === undefined) {
        merged = { ...row, server_updated_at: serverTime() };
      } else {
        const existingWire = table.toWire(existing);
        // The domain row carries no server time, so even an unchanged row is written again.
        merged =
          JSON.stringify(row) === JSON.stringify(existingWire)
            ? { ...existingWire, server_updated_at: existingWire.server_updated_at ?? serverTime() }
            : { ...table.merge(row, existingWire), server_updated_at: serverTime() };
      }
      const invalid = table.validateMerged?.(merged) ?? null;
      if (invalid !== null) {
        throw new SyncValidationError([{ index: results.length, id: row.id, message: invalid }]);
      }
      const serverUpdatedAt = merged.server_updated_at ?? serverTime();
      const saved = await rows.upsert(userId, table.fromWire(merged), serverUpdatedAt);
      results.push(table.toWire(saved, serverUpdatedAt));
    }
    return results;
  });
}

export function createMusicPracticeSyncService(
  deps: MusicPracticeSyncServiceDeps,
): MusicPracticeSyncService {
  const now = deps.now ?? (() => new Date());
  const clock = createServerClock(now);

  const tables = {
    compositions: {
      repo: deps.compositions,
      toWire: musicCompositionToWire,
      fromWire: wireToMusicComposition,
      merge: mergeMusicComposition,
    } satisfies ServerTable<
      MusicComposition,
      MusicCompositionWire,
      ServerMusicPracticeCompositionRepository
    >,
    djSets: {
      repo: deps.djSets,
      toWire: djSetToWire,
      fromWire: wireToDjSet,
      merge: mergeDjSet,
    } satisfies ServerTable<DjSet, DjSetWire, ServerMusicPracticeDjSetRepository>,
    instruments: {
      repo: deps.instruments,
      toWire: practiceInstrumentToWire,
      fromWire: wireToPracticeInstrument,
      merge: mergePracticeInstrument,
    } satisfies ServerTable<
      PracticeInstrument,
      PracticeInstrumentWire,
      ServerMusicPracticeInstrumentRepository
    >,
    exercises: {
      repo: deps.exercises,
      toWire: practiceExerciseToWire,
      fromWire: wireToPracticeExercise,
      merge: mergePracticeExercise,
    } satisfies ServerTable<
      PracticeExercise,
      PracticeExerciseWire,
      ServerMusicPracticeExerciseRepository
    >,
    plans: {
      repo: deps.plans,
      toWire: practicePlanToWire,
      fromWire: wireToPracticePlan,
      merge: mergePracticePlan,
      // One active plan: activating this one deactivates the others.
      beforeRow: async (inner, userId, row, time) => {
        if (row.is_active) await inner.demoteOtherActivePlans(userId, row.id, time());
      },
    } satisfies ServerTable<PracticePlan, PracticePlanWire, ServerMusicPracticePlanRepository>,
    logs: {
      repo: deps.logs,
      toWire: practiceLogToWire,
      fromWire: wireToPracticeLog,
      merge: mergePracticeLog,
    } satisfies ServerTable<PracticeLog, PracticeLogWire, ServerMusicPracticeLogRepository>,
    learningPieces: {
      repo: deps.learningPieces,
      toWire: learningPieceToWire,
      fromWire: wireToLearningPiece,
      merge: mergeLearningPiece,
    } satisfies ServerTable<
      LearningPiece,
      LearningPieceWire,
      ServerMusicPracticeLearningPieceRepository
    >,
    compositionSessions: {
      repo: deps.compositionSessions,
      toWire: compositionSessionToWire,
      fromWire: wireToCompositionSession,
      merge: mergeCompositionSession,
      // The stop pair shares one stamp; a start edited on one device and a stop on another must
      // still leave a coherent timer (the database checks refuse it otherwise).
      validateMerged: (merged) => validateCompositionSession(wireToCompositionSession(merged)),
    } satisfies ServerTable<
      CompositionSession,
      CompositionSessionWire,
      ServerMusicPracticeCompositionSessionRepository
    >,
  };

  return {
    async push(userId, body) {
      assertUserId(userId);
      const validated = validatePushMusicPractice(body, {
        today: musicPracticeServerToday(now()),
      });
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
        pushTable(userId, tables.compositions, validated.compositions, clock.nextStamp),
        pushTable(userId, tables.djSets, validated.djSets, clock.nextStamp),
        pushTable(userId, tables.instruments, validated.instruments, clock.nextStamp),
        pushTable(userId, tables.exercises, validated.exercises, clock.nextStamp),
        pushTable(userId, tables.plans, validated.plans, clock.nextStamp),
        pushTable(userId, tables.logs, validated.logs, clock.nextStamp),
        pushTable(userId, tables.learningPieces, validated.learningPieces, clock.nextStamp),
        pushTable(
          userId,
          tables.compositionSessions,
          validated.compositionSessions,
          clock.nextStamp,
        ),
      ]);
      await clock.catchUp();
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

    async pull(userId, since, limit) {
      assertUserId(userId);
      const query = { userId, since: since === null ? null : new Date(since), limit };
      // One lock for the group: any of its repositories waits for the pushes to all eight tables.
      const horizon = await openPull(deps.compositions, userId, clock);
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
        readStampedPage(tables.compositions.repo, tables.compositions.toWire, query),
        readStampedPage(tables.djSets.repo, tables.djSets.toWire, query),
        readStampedPage(tables.instruments.repo, tables.instruments.toWire, query),
        readStampedPage(tables.exercises.repo, tables.exercises.toWire, query),
        readStampedPage(tables.plans.repo, tables.plans.toWire, query),
        readStampedPage(tables.logs.repo, tables.logs.toWire, query),
        readStampedPage(tables.learningPieces.repo, tables.learningPieces.toWire, query),
        readStampedPage(tables.compositionSessions.repo, tables.compositionSessions.toWire, query),
      ]);
      return {
        compositions: compositions.rows,
        djSets: djSets.rows,
        instruments: instruments.rows,
        exercises: exercises.rows,
        plans: plans.rows,
        logs: logs.rows,
        learningPieces: learningPieces.rows,
        compositionSessions: compositionSessions.rows,
        // A table that filled its page holds the cursor at its last row (pullCursor, as fitness).
        ...pullCursor(
          [
            compositions,
            djSets,
            instruments,
            exercises,
            plans,
            logs,
            learningPieces,
            compositionSessions,
          ],
          since,
          horizon,
        ),
      };
    },
  };
}
