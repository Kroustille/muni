import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSessionUseCases } from "@/application/auth/sessions";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";

const APP_URL = "http://localhost:3000";

type Pull = (userId: string, since: string | null, limit: number) => Promise<unknown>;

type HardeningTestContainer = {
  sessions: ReturnType<typeof createSessionUseCases>;
  sync: { pull: ReturnType<typeof vi.fn<Pull>> };
  bookQuoteSync: { pull: ReturnType<typeof vi.fn<Pull>> };
  movieQuoteSync: { pull: ReturnType<typeof vi.fn<Pull>> };
  lookupMovieStreaming: ReturnType<typeof vi.fn<(imdbId: string) => Promise<unknown[]>>>;
};

const state = vi.hoisted(() => ({ container: null as unknown as HardeningTestContainer }));

vi.mock("@/app/api/_lib/server-container", () => ({
  getServerContainer: () => state.container,
}));

let auth: InMemoryAuth;
let idCounter: number;

function buildContainer(): HardeningTestContainer {
  return {
    sessions: createSessionUseCases({
      users: auth.users,
      sessions: auth.sessions,
      tokens: auth.tokens,
      ids: { newId: () => `id-${++idCounter}` },
      now: () => new Date(),
    }),
    sync: { pull: vi.fn<Pull>(async () => ({ items: [], cursor: "" })) },
    bookQuoteSync: { pull: vi.fn<Pull>(async () => ({ quotes: [], cursor: "" })) },
    movieQuoteSync: { pull: vi.fn<Pull>(async () => ({ quotes: [], cursor: "" })) },
    lookupMovieStreaming: vi.fn(async () => []),
  };
}

async function sessionCookie(): Promise<string> {
  const { sessionToken } = await state.container.sessions.signInWithIdentity({
    email: "hardening@example.test",
  });
  return `${SESSION_COOKIE_NAME}=${sessionToken}`;
}

async function get(path: string): Promise<Request> {
  return new Request(`${APP_URL}${path}`, { headers: { cookie: await sessionCookie() } });
}

beforeEach(() => {
  auth = createInMemoryAuth();
  idCounter = 0;
  state.container = buildContainer();
});

const PULL_ROUTES = [
  {
    path: "/api/sync/pull",
    load: () => import("@/app/api/sync/pull/route"),
    service: () => state.container.sync.pull,
    defaultLimit: 50,
  },
  {
    path: "/api/sync/quotes/pull",
    load: () => import("@/app/api/sync/quotes/pull/route"),
    service: () => state.container.bookQuoteSync.pull,
    defaultLimit: 500,
  },
  {
    path: "/api/sync/movie-quotes/pull",
    load: () => import("@/app/api/sync/movie-quotes/pull/route"),
    service: () => state.container.movieQuoteSync.pull,
    defaultLimit: 500,
  },
] as const;

describe.each(PULL_ROUTES)(
  "GET $path query validation",
  ({ path, load, service, defaultLimit }) => {
    it.each(["abc", "1e7", "0", "-5", "501", "2.5"])("rejects limit=%s with 400", async (limit) => {
      const { GET } = await load();
      const response = await GET(await get(`${path}?limit=${limit}`));
      expect(response.status).toBe(400);
      expect(service()).not.toHaveBeenCalled();
    });

    it("passes a valid since and limit through", async () => {
      const { GET } = await load();
      const response = await GET(await get(`${path}?since=2026-01-01T00%3A00%3A00.000Z&limit=500`));
      expect(response.status).toBe(200);
      expect(service()).toHaveBeenCalledWith(expect.any(String), "2026-01-01T00:00:00.000Z", 500);
    });

    it("keeps the default limit and a missing since", async () => {
      const { GET } = await load();
      expect((await GET(await get(path))).status).toBe(200);
      expect(service()).toHaveBeenCalledWith(expect.any(String), null, defaultLimit);
    });
  },
);

describe("GET /api/movies/streaming", () => {
  it.each(["not-an-id", "tt12", "tt1234567890", "nm0000123", "tt0211915%0Aevil"])(
    "rejects imdbId=%s with 400 without touching the cache",
    async (imdbId) => {
      const { GET } = await import("@/app/api/movies/streaming/route");
      const response = await GET(await get(`/api/movies/streaming?imdbId=${imdbId}`));
      expect(response.status).toBe(400);
      expect(state.container.lookupMovieStreaming).not.toHaveBeenCalled();
    },
  );

  it("looks up a well-formed IMDb id", async () => {
    const { GET } = await import("@/app/api/movies/streaming/route");
    const response = await GET(await get("/api/movies/streaming?imdbId=tt0211915"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ providers: [] });
    expect(state.container.lookupMovieStreaming).toHaveBeenCalledWith("tt0211915");
  });
});
