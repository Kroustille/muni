import { createUuidIdGenerator } from "@/adapters/browser/id-generator";
import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import { createPostgresFitnessScheduledSessionRepository } from "@/adapters/postgres/fitness-scheduled-session-repository";
import { createPostgresFitnessSessionTemplateRepository } from "@/adapters/postgres/fitness-session-template-repository";
import { createPostgresFitnessSettingsRepository } from "@/adapters/postgres/fitness-settings-repository";
import { createPostgresFitnessSkipRepository } from "@/adapters/postgres/fitness-skip-repository";
import { createPostgresFitnessWorkoutRepository } from "@/adapters/postgres/fitness-workout-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { resetServerContainer } from "@/app/api/_lib/server-container";
import { GET as pullRoute } from "@/app/api/sync/fitness/pull/route";
import { POST as pushRoute } from "@/app/api/sync/fitness/push/route";
import { createSessionUseCases } from "@/application/auth/sessions";
import { createFitnessSyncService } from "@/application/server/fitness-sync-service";
import { wireClientFitnessSync, type ClientFitnessBundle } from "@/composition/client-fitness-sync";
import type { ServerContainer } from "@/composition/server";
import { InMemoryItemRepository } from "./in-memory-item-repository";
import { createTestDatabase, type TestDatabase } from "./postgres-test-db";

/**
 * Devices of one person syncing fitness rows through the real `/api/sync/fitness/*` route
 * handlers, the server merge and PostgreSQL, each with its own IndexedDB (fake-indexeddb) and
 * the composition the app wires (`wireClientFitnessSync`).
 */

const APP_URL = "http://muni.test";
const PULL_LIMIT = 100;

export type FitnessDevice = {
  fitness: ClientFitnessBundle;
  db: MuniDb;
  /** How many times the device asked for a sync after a local write. */
  localWrites(): number;
  sync(): Promise<void>;
};

export type FitnessSyncServer = {
  testDb: TestDatabase;
  device(name: string): Promise<FitnessDevice>;
  /** Empties the fitness tables between tests. */
  clear(): Promise<void>;
  stop(): Promise<void>;
};

let dbCounter = 0;

export async function startFitnessSyncServer(email: string): Promise<FitnessSyncServer> {
  const testDb = await createTestDatabase();
  const sessions = createSessionUseCases({
    users: createPostgresUserRepository(testDb.db),
    sessions: createPostgresSessionRepository(testDb.db),
    tokens: createTokenGenerator(),
    ids: createUuidIdGenerator(),
    now: () => new Date(),
  });
  const fitnessSync = createFitnessSyncService({
    templates: createPostgresFitnessSessionTemplateRepository(testDb.db),
    scheduled: createPostgresFitnessScheduledSessionRepository(testDb.db),
    workouts: createPostgresFitnessWorkoutRepository(testDb.db),
    skips: createPostgresFitnessSkipRepository(testDb.db),
    settings: createPostgresFitnessSettingsRepository(testDb.db),
  });
  // The fitness routes read only these three from the container.
  resetServerContainer({ appUrl: APP_URL, sessions, fitnessSync } as unknown as ServerContainer);
  const { sessionToken } = await sessions.signInWithIdentity({ email });

  const routesFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
    headers.set("origin", APP_URL);
    const request = new Request(url, { method: init?.method ?? "GET", headers, body: init?.body });
    if (url.pathname === "/api/sync/fitness/push") return pushRoute(request);
    if (url.pathname === "/api/sync/fitness/pull") return pullRoute(request);
    throw new Error(`No route for ${url.pathname}`);
  };

  return {
    testDb,

    async device(name) {
      const items = new InMemoryItemRepository();
      await items.meta.set("deviceId", name);
      const db = await openMuniDb(`fitness-devices-${name}-${Date.now()}-${dbCounter++}`);
      let writes = 0;
      const fitness = wireClientFitnessSync({
        db,
        items,
        pullLimit: PULL_LIMIT,
        onLocalWrite: () => {
          writes += 1;
        },
        fetch: routesFetch,
        baseUrl: APP_URL,
      });
      return {
        fitness,
        db,
        localWrites: () => writes,
        sync: async () => {
          await fitness.fitnessEngine.run();
        },
      };
    },

    async clear() {
      for (const table of [
        "fitness_workout_log",
        "fitness_skip_record",
        "fitness_scheduled_session",
        "fitness_session_template",
        "fitness_user_settings",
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
