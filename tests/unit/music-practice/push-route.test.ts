import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { resetServerContainer } from "@/app/api/_lib/server-container";
import { POST as pushRoute } from "@/app/api/sync/music-practice/push/route";
import type { MusicPracticeSyncPayload } from "@/application/ports/music-practice-remote-store";
import { SyncValidationError } from "@/application/server/sync-service";
import type { ServerContainer } from "@/composition/server";
import { musicCompositionToWire } from "@/domain/music-composition";
import { buildMusicComposition, buildSession, sessionFixtureToWire } from "./fixtures";

/**
 * 022 release 1 (contract composition-sync-api § 1d): the push route refuses a top-level key it
 * does not know with 400, so a server rolled back under a later client never acknowledges rows it
 * cannot store; the client then keeps its outbox (`sync-engine.test.ts`).
 */

const APP_URL = "http://muni.test";
const TOKEN = "session-token";
const USER = "10000000-0000-4000-8000-000000000001";

let pushed: unknown[];
let refuse: SyncValidationError | null;

function emptyPayload(): MusicPracticeSyncPayload {
  return {
    compositions: [],
    djSets: [],
    instruments: [],
    exercises: [],
    plans: [],
    logs: [],
    learningPieces: [],
    compositionSessions: [],
  };
}

beforeEach(() => {
  pushed = [];
  refuse = null;
  resetServerContainer({
    appUrl: APP_URL,
    sessions: {
      validateSession: async (token: string) =>
        token === TOKEN ? { userId: USER, email: "a@muni.test" } : null,
    },
    musicPracticeSync: {
      push: async (userId: string, body: unknown) => {
        pushed.push({ userId, body });
        if (refuse !== null) throw refuse;
        return emptyPayload();
      },
      pull: async () => ({ ...emptyPayload(), cursor: "", hasMore: false }),
    },
  } as unknown as ServerContainer);
});

afterEach(() => {
  resetServerContainer();
});

function push(body: unknown): Promise<Response> {
  return pushRoute(
    new Request(`${APP_URL}/api/sync/music-practice/push`, {
      method: "POST",
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${TOKEN}`,
        origin: APP_URL,
        "content-type": "application/json",
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/sync/music-practice/push body", () => {
  it("answers 400 to an unknown top-level key and pushes nothing", async () => {
    const response = await push({
      compositions: [musicCompositionToWire(buildMusicComposition())],
      futureTable: [sessionFixtureToWire(buildSession("ended"))],
    });
    expect(response.status).toBe(400);
    expect(pushed).toEqual([]);
  });

  it("answers 400 to a body that is not an object of arrays", async () => {
    expect((await push("[]")).status).toBe(400);
    expect((await push({ compositions: {} })).status).toBe(400);
    expect((await push("not json")).status).toBe(400);
    expect(pushed).toEqual([]);
  });

  it("passes the seven known tables to the service, all or some of them", async () => {
    const wire = musicCompositionToWire(buildMusicComposition());
    expect((await push({ ...emptyPayload(), compositions: [wire] })).status).toBe(200);
    expect((await push({ compositions: [wire] })).status).toBe(200);
    expect((await push({})).status).toBe(200);
    expect(pushed).toEqual([
      { userId: USER, body: { ...emptyPayload(), compositions: [wire] } },
      { userId: USER, body: { compositions: [wire] } },
      { userId: USER, body: {} },
    ]);
  });

  it("answers 422 with the row errors when the service refuses the batch", async () => {
    refuse = new SyncValidationError([
      { index: 0, id: "x", message: "date cannot be in the future" },
    ]);
    const response = await push({
      compositions: [musicCompositionToWire(buildMusicComposition())],
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      errors: [{ index: 0, id: "x", message: "date cannot be in the future" }],
    });
  });

  it("refuses more than 500 rows in all", async () => {
    const wire = musicCompositionToWire(buildMusicComposition());
    const response = await push({
      compositions: Array(300).fill(wire),
      logs: Array(201).fill(wire),
    });
    expect(response.status).toBe(422);
    expect(pushed).toEqual([]);
  });

  it("answers 401 without a session and 403 from another origin", async () => {
    const anonymous = await pushRoute(
      new Request(`${APP_URL}/api/sync/music-practice/push`, {
        method: "POST",
        headers: { origin: APP_URL },
        body: "{}",
      }),
    );
    expect(anonymous.status).toBe(401);
    const foreign = await pushRoute(
      new Request(`${APP_URL}/api/sync/music-practice/push`, {
        method: "POST",
        headers: { cookie: `${SESSION_COOKIE_NAME}=${TOKEN}`, origin: "https://elsewhere.test" },
        body: "{}",
      }),
    );
    expect(foreign.status).toBe(403);
  });
});
