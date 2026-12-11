import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSessionUseCases } from "@/application/auth/sessions";
import type { CodeProjectsPayload } from "@/application/ports/code-projects-repositories";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { codeProjectToWire } from "@/domain/code-project";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";
import { buildProject } from "../unit/code-projects/fixtures";

/** 020 routes: session, same-origin POST, 500-row cap, row errors as 422, pull without Origin. */

const APP_URL = "http://localhost:3000";

type Push = (userId: string, body: CodeProjectsPayload) => Promise<CodeProjectsPayload>;
type Pull = (userId: string, since: string | null, limit: number) => Promise<unknown>;

type RouteTestContainer = {
  appUrl: string;
  sessions: ReturnType<typeof createSessionUseCases>;
  codeProjectsSync: { push: ReturnType<typeof vi.fn<Push>>; pull: ReturnType<typeof vi.fn<Pull>> };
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
    codeProjectsSync: {
      push: vi.fn<Push>(async (_userId, body) => body),
      pull: vi.fn<Pull>(async () => ({ projects: [], progress: [], cursor: "", hasMore: false })),
    },
  };
});

async function cookie(): Promise<string> {
  const { sessionToken } = await state.container.sessions.signInWithIdentity({
    email: "code-projects@example.test",
  });
  return `${SESSION_COOKIE_NAME}=${sessionToken}`;
}

async function post(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const { POST } = await import("@/app/api/sync/code-projects/push/route");
  return POST(
    new Request(`${APP_URL}/api/sync/code-projects/push`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL, ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/sync/code-projects/push", () => {
  it("needs a session", async () => {
    expect((await post({ projects: [] })).status).toBe(401);
  });

  it("refuses another origin", async () => {
    const response = await post(
      { projects: [] },
      { cookie: await cookie(), origin: "https://evil.test" },
    );
    expect(response.status).toBe(403);
  });

  it("refuses more than 500 rows", async () => {
    const response = await post(
      {
        projects: Array.from({ length: 300 }, () => ({})),
        progress: Array.from({ length: 201 }, () => ({})),
      },
      { cookie: await cookie() },
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ errors: [{ message: "batch exceeds 500 rows" }] });
    expect(state.container.codeProjectsSync.push).not.toHaveBeenCalled();
  });

  it("answers row errors with 422 and valid batches with the stored rows", async () => {
    const project = codeProjectToWire(buildProject());
    const bad = await post(
      { projects: [{ ...project, url: "javascript:alert(1)" }] },
      { cookie: await cookie() },
    );
    expect(bad.status).toBe(422);
    expect(await bad.json()).toEqual({
      errors: [{ index: 0, id: project.id, message: "invalid url" }],
    });

    const good = await post({ projects: [project] }, { cookie: await cookie() });
    expect(good.status).toBe(200);
    expect(await good.json()).toEqual({ projects: [project], progress: [] });
  });
});

describe("GET /api/sync/code-projects/pull", () => {
  it("needs a session but no Origin, and passes the cursor and limit", async () => {
    const { GET } = await import("@/app/api/sync/code-projects/pull/route");
    expect((await GET(new Request(`${APP_URL}/api/sync/code-projects/pull`))).status).toBe(401);
    const response = await GET(
      new Request(`${APP_URL}/api/sync/code-projects/pull?since=2026-12-10T00:00:00.000Z&limit=2`, {
        headers: { cookie: await cookie() },
      }),
    );
    expect(response.status).toBe(200);
    expect(state.container.codeProjectsSync.pull).toHaveBeenCalledWith(
      expect.any(String),
      "2026-12-10T00:00:00.000Z",
      2,
    );
  });
});
