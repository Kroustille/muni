import { describe, expect, it } from "vitest";

import {
  createMusicPracticeSyncService,
  musicPracticeServerToday,
  validatePushMusicPractice,
} from "@/application/server/music-practice-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import { djSetToWire, type DjSet } from "@/domain/dj-set";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { LearningPiece } from "@/domain/learning-piece";
import { musicCompositionToWire, type MusicComposition } from "@/domain/music-composition";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import { practiceLogToWire, type PracticeLog } from "@/domain/practice-log";
import type { PracticePlan } from "@/domain/practice-plan";
import {
  PARIS_DAY_CASES,
  SERVER_DAY_CASE,
  buildDjSet,
  buildLearningPiece,
  buildMusicComposition,
  buildPracticeInstrument,
  buildPracticeLog,
} from "./fixtures";

describe("validatePushMusicPractice", () => {
  it("rejects invalid finished composition", () => {
    const badComposition = musicCompositionToWire(
      buildMusicComposition({ status: "finished", finishedAt: null }),
    );
    expect(() =>
      validatePushMusicPractice({
        compositions: [badComposition],
        djSets: [],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
  });

  it("rejects performed dj set without performedAt", () => {
    const bad = djSetToWire(buildDjSet({ status: "performed", performedAt: null }));
    expect(() =>
      validatePushMusicPractice({
        compositions: [],
        djSets: [bad],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
  });

  it("rejects user_id in push body", () => {
    const wire = musicCompositionToWire(buildMusicComposition());
    expect(() =>
      validatePushMusicPractice({
        compositions: [{ ...wire, user_id: "bad" } as typeof wire],
        djSets: [],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
  });

  it("accepts valid composition batch", () => {
    const wire = musicCompositionToWire(buildMusicComposition());
    const validated = validatePushMusicPractice({
      compositions: [wire],
      djSets: [],
      instruments: [],
      exercises: [],
      plans: [],
      logs: [],
      learningPieces: [],
    });
    expect(validated.compositions[0]?.title).toBe(wire.title);
  });

  it("rejects invalid wire rows for each entity family", () => {
    expect(() =>
      validatePushMusicPractice({
        compositions: [null],
        djSets: [],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
    const composition = musicCompositionToWire(buildMusicComposition());
    expect(() =>
      validatePushMusicPractice({
        compositions: [],
        djSets: [{ ...djSetToWire(buildDjSet()), title: "" }],
        instruments: [],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
    expect(() =>
      validatePushMusicPractice({
        compositions: [],
        djSets: [],
        instruments: [{ user_id: "x", ...composition } as never],
        exercises: [],
        plans: [],
        logs: [],
        learningPieces: [],
      }),
    ).toThrow();
  });
});

/**
 * 022 release 1 (contract composition-sync-api § 1b, § 1c): the pull pages each table on its own
 * and says whether more is waiting; each pushed row takes its own server time, stored as answered;
 * the server's « not in the future » checks use the Paris day plus one day.
 */

type StoredRow<T> = { row: T; serverUpdatedAt: string };

/** An in-memory server repository: rows with their server time, paged like PostgreSQL. */
function fakeServerRepo<T extends { id: string }>() {
  const rows = new Map<string, StoredRow<T>>();
  const repo = {
    rows,
    seed(row: T, serverUpdatedAt: string) {
      rows.set(row.id, { row: structuredClone(row), serverUpdatedAt });
    },
    settled: async () => undefined,
    transaction: <R>(_userId: string, fn: (inner: never) => Promise<R>): Promise<R> =>
      fn(repo as never),
    findByIds: async (_userId: string, ids: string[]) =>
      ids.flatMap((id) => (rows.has(id) ? [structuredClone(rows.get(id)!.row)] : [])),
    upsert: async (_userId: string, row: T, serverTime?: string) => {
      rows.set(row.id, {
        row: structuredClone(row),
        serverUpdatedAt: serverTime ?? new Date().toISOString(),
      });
      return row;
    },
    pullSince: async (_userId: string, since: Date | null, limit: number) =>
      [...rows.values()]
        .filter((entry) => since === null || entry.serverUpdatedAt > since.toISOString())
        .sort(
          (a, b) =>
            a.serverUpdatedAt.localeCompare(b.serverUpdatedAt) || a.row.id.localeCompare(b.row.id),
        )
        .slice(0, limit)
        .map((entry) => ({
          ...structuredClone(entry.row),
          serverUpdatedAt: entry.serverUpdatedAt,
        })),
    demoteOtherActivePlans: async () => undefined,
  };
  return repo;
}

function fakeServer(now?: () => Date) {
  const repos = {
    compositions: fakeServerRepo<MusicComposition>(),
    djSets: fakeServerRepo<DjSet>(),
    instruments: fakeServerRepo<PracticeInstrument>(),
    exercises: fakeServerRepo<PracticeExercise>(),
    plans: fakeServerRepo<PracticePlan>(),
    logs: fakeServerRepo<PracticeLog>(),
    learningPieces: fakeServerRepo<LearningPiece>(),
    compositionSessions: fakeServerRepo<CompositionSession>(),
  };
  const service = createMusicPracticeSyncService({ ...repos, now } as never);
  return { repos, service };
}

const USER = "10000000-0000-4000-8000-000000000001";
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 10, 18, 0, seconds)).toISOString();
const logId = (index: number) => `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`;

describe("music-practice pull paging (§ 1b)", () => {
  it("sends each row's server time, and holds the cursor at a full page's last row", async () => {
    const { repos, service } = fakeServer();
    for (const index of [1, 2, 3]) {
      repos.logs.seed(buildPracticeLog({ id: logId(index) }), at(index * 10));
    }
    // A composition changed after the end of the first page of logs.
    const composition = buildMusicComposition();
    repos.compositions.seed(composition, at(25));

    const first = await service.pull(USER, null, 2);
    expect(first.logs.map((wire) => wire.id)).toEqual([logId(1), logId(2)]);
    expect(first.logs.map((wire) => wire.server_updated_at)).toEqual([at(10), at(20)]);
    expect(first.compositions.map((wire) => wire.server_updated_at)).toEqual([at(25)]);
    expect(first).toMatchObject({ cursor: at(20), hasMore: true });

    const second = await service.pull(USER, first.cursor, 2);
    expect(second.logs.map((wire) => wire.id)).toEqual([logId(3)]);
    // Rows of tables that did not fill their page may come again: applying them is idempotent.
    expect(second.compositions.map((wire) => wire.id)).toEqual([composition.id]);
    expect(second).toMatchObject({ cursor: at(30), hasMore: false });
  });

  it("answers the latest server time and no more when no table fills its page", async () => {
    const { repos, service } = fakeServer();
    repos.instruments.seed(buildPracticeInstrument(), at(5));
    repos.learningPieces.seed(buildLearningPiece(), at(7));
    expect(await service.pull(USER, null, 100)).toMatchObject({ cursor: at(7), hasMore: false });
  });

  it("keeps the cursor it was given when nothing changed", async () => {
    const { service } = fakeServer();
    expect(await service.pull(USER, at(42), 100)).toMatchObject({ cursor: at(42), hasMore: false });
  });

  it("gives each pushed row its own server time, stored as answered", async () => {
    const fixed = new Date(SERVER_DAY_CASE.now);
    const { repos, service } = fakeServer(() => fixed);
    const ids = [1, 2, 3].map(logId);
    const answer = await service.push(USER, {
      logs: ids.map((id) => practiceLogToWire(buildPracticeLog({ id }))),
      compositions: [musicCompositionToWire(buildMusicComposition())],
    });
    const times = [...answer.logs, ...answer.compositions].map((wire) => wire.server_updated_at);
    expect(new Set(times).size).toBe(4);
    for (const wire of answer.logs) {
      expect(repos.logs.rows.get(wire.id)?.serverUpdatedAt).toBe(wire.server_updated_at);
    }
    expect(times.every((time) => (time ?? "") >= fixed.toISOString())).toBe(true);
  });
});

describe("the server's day (§ 1c)", () => {
  it.each(PARIS_DAY_CASES)(
    "$label: the Paris day of the instant plus one day",
    ({ instant, day }) => {
      const next = new Date(`${day}T12:00:00.000Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      expect(musicPracticeServerToday(new Date(instant))).toBe(next.toISOString().slice(0, 10));
    },
  );

  const withLastWorkedAt = (lastWorkedAt: string) => ({
    compositions: [musicCompositionToWire(buildMusicComposition({ lastWorkedAt }))],
  });
  /** The server day at 23:30 UTC on 10 Dec. */
  const serverToday = () => musicPracticeServerToday(new Date(SERVER_DAY_CASE.now));

  it("accepts Paris today and the day after at 23:30 UTC, refuses Paris today + 2", () => {
    const today = serverToday();
    expect(today).toBe(SERVER_DAY_CASE.latestAccepted);
    expect(() =>
      validatePushMusicPractice(withLastWorkedAt(SERVER_DAY_CASE.parisToday), { today }),
    ).not.toThrow();
    expect(() =>
      validatePushMusicPractice(withLastWorkedAt(SERVER_DAY_CASE.latestAccepted), { today }),
    ).not.toThrow();
    expect(() =>
      validatePushMusicPractice(withLastWorkedAt(SERVER_DAY_CASE.firstRefused), { today }),
    ).toThrow(SyncValidationError);
  });

  it("checks a finished composition and a performed DJ set against the same day", () => {
    const today = serverToday();
    const finished = (finishedAt: string) => ({
      compositions: [
        musicCompositionToWire(buildMusicComposition({ status: "finished", finishedAt })),
      ],
    });
    const performed = (performedAt: string) => ({
      djSets: [djSetToWire(buildDjSet({ status: "performed", performedAt }))],
    });
    expect(() =>
      validatePushMusicPractice(finished(SERVER_DAY_CASE.parisToday), { today }),
    ).not.toThrow();
    expect(() =>
      validatePushMusicPractice(finished(SERVER_DAY_CASE.firstRefused), { today }),
    ).toThrow(SyncValidationError);
    expect(() =>
      validatePushMusicPractice(performed(SERVER_DAY_CASE.parisToday), { today }),
    ).not.toThrow();
    expect(() =>
      validatePushMusicPractice(performed(SERVER_DAY_CASE.firstRefused), { today }),
    ).toThrow(SyncValidationError);
  });

  it("the service checks a push with its injected clock", async () => {
    const { repos, service } = fakeServer(() => new Date(SERVER_DAY_CASE.now));
    const accepted = buildMusicComposition({ lastWorkedAt: SERVER_DAY_CASE.parisToday });
    await service.push(USER, { compositions: [musicCompositionToWire(accepted)] });
    expect(repos.compositions.rows.has(accepted.id)).toBe(true);

    const refused = buildMusicComposition({
      id: "99999999-9999-4999-8999-999999999999",
      lastWorkedAt: SERVER_DAY_CASE.firstRefused,
    });
    await expect(
      service.push(USER, { compositions: [musicCompositionToWire(refused)] }),
    ).rejects.toBeInstanceOf(SyncValidationError);
    expect(repos.compositions.rows.has(refused.id)).toBe(false);
  });
});
