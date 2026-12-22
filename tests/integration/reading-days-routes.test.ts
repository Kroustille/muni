import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSessionUseCases } from "@/application/auth/sessions";
import type {
  ReadingDaysPush,
  ReadingDaysPushResult,
} from "@/application/ports/reading-days-repositories";
import { SyncValidationError } from "@/application/server/sync-service";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { readingDayToWire } from "@/domain/reading-day";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";
import { buildReadingDay } from "../unit/reading-days/fixtures";

/** 026 routes: session, same-origin POST, 500-row cap, row errors as 422, pull without Origin. */

const APP_URL = "http://localhost:3000";
const STARTED = "2026-12-15T08:00:00.000Z";

type Push = (userId: string, body: ReadingDaysPush) => Promise<ReadingDaysPushResult>;
type Pull = (userId: string, since: string | null, limit: number) => Promise<unknown>;

type RouteTestContainer = {
  appUrl: string;
  sessions: ReturnType<typeof createSessionUseCases>;
  readingDaysSync: { push: ReturnType<typeof vi.fn<Push>>; pull: ReturnType<typeof vi.fn<Pull>> };
};

const state = vi.hoisted(() => ({ container: null as unknown as RouteTestContainer }));

vi.mock("@/app/api/_lib/server-container", () => ({
  getServerContainer: () => state.container,
}));

let auth: InMemoryAuth;
let idCounter: number;

beforeEach(() => {
  auth = createInMemoryAuth();
  idCounter = 0;
  state.container = {
    appUrl: APP_URL,
    sessions: createSessionUseCases({
      users: auth.users,
      sessions: auth.sessions,
      tokens: auth.tokens,
      ids: { newId: () => `id-${++idCounter}` },
      now: () => new Date(),
    }),
    readingDaysSync: {
      push: vi.fn<Push>(async (_userId, body) => ({
        days: body.days,
        started_at: body.started_at ?? null,
      })),
      pull: vi.fn<Pull>(async () => ({ days: [], cursor: "", hasMore: false, started_at: null })),
    },
  };
});

async function signIn(): Promise<{ cookie: string }> {
  const { sessionToken } = await state.container.sessions.signInWithIdentity({
    email: "reading-days@example.test",
  });
  return { cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` };
}

async function post(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const { POST } = await import("@/app/api/sync/reading-days/push/route");
  return POST(
    new Request(`${APP_URL}/api/sync/reading-days/push`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function get(query: string, headers: Record<string, string> = {}): Promise<Response> {
  const { GET } = await import("@/app/api/sync/reading-days/pull/route");
  return GET(new Request(`${APP_URL}/api/sync/reading-days/pull${query}`, { headers }));
}

describe("POST /api/sync/reading-days/push", () => {
  it("needs a session", async () => {
    expect((await post({ days: [] })).status).toBe(401);
    expect(state.container.readingDaysSync.push).not.toHaveBeenCalled();
  });

  it("refuses another origin", async () => {
    const { cookie } = await signIn();
    expect((await post({ days: [] }, { cookie, origin: "https://evil.test" })).status).toBe(403);
    expect(state.container.readingDaysSync.push).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["no days", {}],
    ["days that are not a list", { days: {} }],
    ["a start date that is not one", { days: [], started_at: "hier" }],
  ])("answers 400 to %s", async (_name, body) => {
    const { cookie } = await signIn();
    expect((await post(body, { cookie })).status).toBe(400);
    expect(state.container.readingDaysSync.push).not.toHaveBeenCalled();
  });

  it("refuses more than 500 rows", async () => {
    const { cookie } = await signIn();
    const response = await post({ days: Array.from({ length: 501 }, () => ({})) }, { cookie });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ errors: [{ message: "batch exceeds 500 rows" }] });
    expect(state.container.readingDaysSync.push).not.toHaveBeenCalled();
  });

  it("answers row errors with 422, from the shape check and from the service", async () => {
    const { cookie } = await signIn();
    const day = readingDayToWire(await buildReadingDay());
    const shape = await post({ days: [{ ...day, user_id: "someone" }] }, { cookie });
    expect(shape.status).toBe(422);
    expect(await shape.json()).toEqual({
      errors: [{ index: 0, id: day.id, message: "user_id must not be present" }],
    });

    const errors = [{ index: 0, id: day.id, message: "read_on is in the future" }];
    state.container.readingDaysSync.push.mockRejectedValueOnce(new SyncValidationError(errors));
    const refused = await post({ days: [day] }, { cookie });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({ errors });
  });

  it("stores a valid batch for the signed-in user", async () => {
    const { cookie } = await signIn();
    const day = readingDayToWire(await buildReadingDay());
    const response = await post({ days: [day], started_at: STARTED }, { cookie });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ days: [day], started_at: STARTED });

    const alone = await post({ days: [day] }, { cookie });
    expect(await alone.json()).toEqual({ days: [day], started_at: null });
    const users = state.container.readingDaysSync.push.mock.calls.map(([userId]) => userId);
    expect(new Set(users).size).toBe(1);
    expect(users[0]).toMatch(/^id-/);
  });
});

describe("GET /api/sync/reading-days/pull", () => {
  it("needs a session but no Origin, and passes the cursor and limit", async () => {
    expect((await get("")).status).toBe(401);
    const { cookie } = await signIn();
    const response = await get("?since=2026-12-10T00:00:00.000Z&limit=500", { cookie });
    expect(response.status).toBe(200);
    expect(state.container.readingDaysSync.pull).toHaveBeenCalledWith(
      expect.stringMatching(/^id-/),
      "2026-12-10T00:00:00.000Z",
      500,
    );
  });

  it("answers 400 to a limit out of bounds", async () => {
    const { cookie } = await signIn();
    for (const limit of ["0", "501", "abc"]) {
      expect((await get(`?limit=${limit}`, { cookie })).status).toBe(400);
    }
    expect(state.container.readingDaysSync.pull).not.toHaveBeenCalled();
  });
});
