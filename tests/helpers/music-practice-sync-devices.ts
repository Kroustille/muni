import { createUuidIdGenerator } from "@/adapters/browser/id-generator";
import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import { createPostgresMusicPracticeCompositionRepository } from "@/adapters/postgres/music-practice-composition-repository";
import { createPostgresMusicPracticeDjSetRepository } from "@/adapters/postgres/music-practice-dj-set-repository";
import { createPostgresMusicPracticeExerciseRepository } from "@/adapters/postgres/music-practice-exercise-repository";
import { createPostgresMusicPracticeInstrumentRepository } from "@/adapters/postgres/music-practice-instrument-repository";
import { createPostgresMusicPracticeLearningPieceRepository } from "@/adapters/postgres/music-practice-learning-piece-repository";
import { createPostgresMusicPracticeCompositionSessionRepository } from "@/adapters/postgres/music-practice-composition-session-repository";
import { createPostgresMusicPracticeLogRepository } from "@/adapters/postgres/music-practice-log-repository";
import { createPostgresMusicPracticePlanRepository } from "@/adapters/postgres/music-practice-plan-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { resetServerContainer } from "@/app/api/_lib/server-container";
import { GET as pullRoute } from "@/app/api/sync/music-practice/pull/route";
import { POST as pushRoute } from "@/app/api/sync/music-practice/push/route";
import { createSessionUseCases } from "@/application/auth/sessions";
import { createMusicPracticeSyncService } from "@/application/server/music-practice-sync-service";
import {
  wireClientMusicPracticeSync,
  type ClientMusicPracticeBundle,
} from "@/composition/client-music-practice-sync";
import type { ServerContainer } from "@/composition/server";
import { InMemoryItemRepository } from "./in-memory-item-repository";
import { createTestDatabase, type TestDatabase } from "./postgres-test-db";

/**
 * Devices of one person syncing music-practice rows through the real
 * `/api/sync/music-practice/*` route handlers, the server merge and PostgreSQL, each with its own
 * IndexedDB (fake-indexeddb) and the composition the app wires (`wireClientMusicPracticeSync`).
 */

export const MUSIC_PRACTICE_APP_URL = "http://muni.test";
const PULL_LIMIT = 100;

/** Rewrites what the routes answer or receive, to play a later server or a later client. */
export type RouteTap = {
  /** Called with each pull answer before the device reads it; returns what the device reads. */
  pullAnswer?: (body: Record<string, unknown>) => Record<string, unknown>;
  /** Called with each push body before the route reads it; returns what the route reads. */
  pushBody?: (body: Record<string, unknown>) => Record<string, unknown>;
};

export type MusicPracticeDevice = {
  musicPractice: ClientMusicPracticeBundle;
  db: MuniDb;
  sync(): Promise<{ quarantined: { id: string; message: string }[] }>;
};

export type MusicPracticeSyncServer = {
  testDb: TestDatabase;
  /** The routes as a `fetch`, signed in as the server's person. */
  routesFetch: typeof fetch;
  /** Every pull answer the routes sent, in order (after any tap). */
  pulls: Record<string, unknown>[];
  /** The server's clock; null for the real one. */
  setNow(now: Date | null): void;
  device(name: string, tap?: RouteTap): Promise<MusicPracticeDevice>;
  /** Empties the music-practice tables between tests. */
  clear(): Promise<void>;
  stop(): Promise<void>;
};

let dbCounter = 0;

export async function startMusicPracticeSyncServer(
  email: string,
): Promise<MusicPracticeSyncServer> {
  const testDb = await createTestDatabase();
  const sessions = createSessionUseCases({
    users: createPostgresUserRepository(testDb.db),
    sessions: createPostgresSessionRepository(testDb.db),
    tokens: createTokenGenerator(),
    ids: createUuidIdGenerator(),
    now: () => new Date(),
  });
  let fixedNow: Date | null = null;
  const musicPracticeSync = createMusicPracticeSyncService({
    compositions: createPostgresMusicPracticeCompositionRepository(testDb.db),
    djSets: createPostgresMusicPracticeDjSetRepository(testDb.db),
    instruments: createPostgresMusicPracticeInstrumentRepository(testDb.db),
    exercises: createPostgresMusicPracticeExerciseRepository(testDb.db),
    plans: createPostgresMusicPracticePlanRepository(testDb.db),
    logs: createPostgresMusicPracticeLogRepository(testDb.db),
    learningPieces: createPostgresMusicPracticeLearningPieceRepository(testDb.db),
    compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(testDb.db),
    now: () => fixedNow ?? new Date(),
  });
  // The music-practice routes read only these three from the container.
  resetServerContainer({
    appUrl: MUSIC_PRACTICE_APP_URL,
    sessions,
    musicPracticeSync,
  } as unknown as ServerContainer);
  const { sessionToken } = await sessions.signInWithIdentity({ email });
  const pulls: Record<string, unknown>[] = [];

  const tappedFetch =
    (tap: RouteTap = {}): typeof fetch =>
    async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
      headers.set("origin", MUSIC_PRACTICE_APP_URL);
      let body = init?.body;
      if (tap.pushBody !== undefined && typeof body === "string") {
        body = JSON.stringify(tap.pushBody(JSON.parse(body) as Record<string, unknown>));
      }
      const request = new Request(url, { method: init?.method ?? "GET", headers, body });
      if (url.pathname === "/api/sync/music-practice/push") return pushRoute(request);
      if (url.pathname !== "/api/sync/music-practice/pull") {
        throw new Error(`No route for ${url.pathname}`);
      }
      const response = await pullRoute(request);
      if (!response.ok) return response;
      const answer = (await response.json()) as Record<string, unknown>;
      const read = tap.pullAnswer?.(answer) ?? answer;
      pulls.push(read);
      return Response.json(read);
    };

  return {
    testDb,
    routesFetch: tappedFetch(),
    pulls,

    setNow(now) {
      fixedNow = now;
    },

    async device(name, tap) {
      const items = new InMemoryItemRepository();
      await items.meta.set("deviceId", name);
      const db = await openMuniDb(`music-practice-devices-${name}-${Date.now()}-${dbCounter++}`);
      const musicPractice = wireClientMusicPracticeSync({
        db,
        items,
        pullLimit: PULL_LIMIT,
        onLocalWrite: () => undefined,
        fetch: tappedFetch(tap),
        baseUrl: MUSIC_PRACTICE_APP_URL,
      });
      return {
        musicPractice,
        db,
        sync: () =>
          musicPractice.musicPracticeEngine.run() as ReturnType<MusicPracticeDevice["sync"]>,
      };
    },

    async clear() {
      pulls.length = 0;
      fixedNow = null;
      for (const table of [
        "music_composition_session",
        "music_composition",
        "dj_set",
        "practice_instrument",
        "practice_exercise",
        "practice_plan",
        "practice_log",
        "learning_piece",
      ]) {
        await testDb.db.deleteFrom(table).execute();
      }
    },

    async stop() {
      resetServerContainer();
      await testDb.destroy();
    },
  };
}
