import { createHash } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

import { createPostgresCoverStore } from "@/adapters/postgres/cover-store";
import { createSessionUseCases } from "@/application/auth/sessions";
import { createMissBudget } from "@/application/covers/miss-budget";
import { createResolveCover, type ResolveCover } from "@/application/covers/resolve-cover";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import {
  fakeBookFetcher,
  fakeImage,
  fakeMovieFetcher,
  upstreamDown,
} from "../helpers/fake-cover-fetchers";
import { createInMemoryAuth, type InMemoryAuth } from "../helpers/in-memory-auth";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

const APP_URL = "http://localhost:3000";

type CoversTestContainer = {
  appUrl: string;
  sessions: ReturnType<typeof createSessionUseCases>;
  resolveCover: ResolveCover;
};

const state = vi.hoisted(() => ({ container: null as unknown as CoversTestContainer }));

vi.mock("@/app/api/_lib/server-container", () => ({
  getServerContainer: () => state.container,
}));

let testDb: TestDatabase;
let auth: InMemoryAuth;
let idCounter = 0;
let books: ReturnType<typeof fakeBookFetcher>;
let movies: ReturnType<typeof fakeMovieFetcher>;

function buildContainer(missBudget = 120): CoversTestContainer {
  const sessions = createSessionUseCases({
    users: auth.users,
    sessions: auth.sessions,
    tokens: auth.tokens,
    ids: { newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}` },
    now: () => new Date(),
  });
  return {
    appUrl: APP_URL,
    sessions,
    resolveCover: createResolveCover({
      store: createPostgresCoverStore(testDb.db),
      books,
      movies,
      missBudget: createMissBudget({ capacity: missBudget, now: () => Date.now() }),
      hash: (bytes) => createHash("sha256").update(bytes).digest("hex"),
      now: () => new Date(),
    }),
  };
}

async function sessionCookie(email = "reader@example.test"): Promise<string> {
  const token = (await state.container.sessions.signInWithIdentity({ email })).sessionToken;
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`${APP_URL}${path}`, { headers });
}

async function bookRoute() {
  return (await import("@/app/api/covers/book/route")).GET;
}

async function movieRoute() {
  return (await import("@/app/api/covers/movie/route")).GET;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
});

afterAll(async () => {
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("cover_cache").execute();
  auth = createInMemoryAuth();
  books = fakeBookFetcher({
    isbn: { "9782070612758": [2137711], "9780000000002": [] },
    images: { 2137711: fakeImage(1) },
  });
  movies = fakeMovieFetcher({
    files: { Q132689: { poster: "CasablancaPoster-Gold.jpg", image: null } },
    imdb: { tt0034583: "Q132689" },
    images: { "CasablancaPoster-Gold.jpg": fakeImage(2) },
  });
  state.container = buildContainer();
});

describe("GET /api/covers/book and /api/covers/movie", () => {
  it("answers 401 without a session, never calling upstream", async () => {
    const GET = await bookRoute();
    const response = await GET(get("/api/covers/book?isbn=9782070612758"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(books.calls).toEqual([]);
    const movie = await (await movieRoute())(get("/api/covers/movie?qid=Q132689"));
    expect(movie.status).toBe(401);
  });

  it("answers 400 invalid_key when no valid key remains (URLs are never accepted)", async () => {
    const cookie = await sessionCookie();
    for (const query of ["", "isbn=123", "url=https://evil.test/a.jpg", "work=x&olcover=-1"]) {
      const response = await (await bookRoute())(get(`/api/covers/book?${query}`, { cookie }));
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({ error: "invalid_key" });
    }
    const movie = await (await movieRoute())(get("/api/covers/movie?file=Poster.jpg", { cookie }));
    expect(movie.status).toBe(400);
    expect(books.calls).toEqual([]);
  });

  it("answers 200 with the image, its ETag and the caching headers", async () => {
    const cookie = await sessionCookie();
    const response = await (
      await bookRoute()
    )(get("/api/covers/book?isbn=978-2-07-061275-8&size=s", { cookie }));
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes).toEqual(fakeImage(1).bytes);
    const etag = createHash("sha256").update(bytes).digest("hex");
    expect(response.headers.get("etag")).toBe(`"${etag}"`);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe(
      "private, max-age=604800, stale-while-revalidate=2592000",
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'");
  });

  it("answers 304 when If-None-Match matches, from the cache", async () => {
    const cookie = await sessionCookie();
    const first = await (await bookRoute())(get("/api/covers/book?isbn=9782070612758", { cookie }));
    const etag = first.headers.get("etag") ?? "";
    const second = await (
      await bookRoute()
    )(get("/api/covers/book?isbn=9782070612758", { cookie, "if-none-match": etag }));
    expect(second.status).toBe(304);
    expect(second.headers.get("etag")).toBe(etag);
    expect(await second.text()).toBe("");
    expect(books.calls).toEqual(["isbn:9782070612758", "image:2137711:s"]);
  });

  it("serves posters from the movie route", async () => {
    const cookie = await sessionCookie();
    const response = await (
      await movieRoute()
    )(get("/api/covers/movie?imdb=tt0034583&size=m", { cookie }));
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(fakeImage(2).bytes);
    expect(movies.calls).toEqual([
      "imdb:tt0034583",
      "files:Q132689",
      "image:CasablancaPoster-Gold.jpg:m",
    ]);
  });

  it("answers 404 no_cover and caches the none row", async () => {
    const cookie = await sessionCookie();
    for (let i = 0; i < 2; i += 1) {
      const response = await (
        await bookRoute()
      )(get("/api/covers/book?isbn=9780000000002", { cookie }));
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, max-age=86400");
      await expect(response.json()).resolves.toEqual({ error: "no_cover" });
    }
    expect(books.calls).toEqual(["isbn:9780000000002"]);
    const row = await testDb.db
      .selectFrom("cover_cache")
      .select(["status", "byte_size"])
      .where("cache_key", "=", "book|isbn=9780000000002|s")
      .executeTakeFirst();
    expect(row).toEqual({ status: "none", byte_size: 0 });
  });

  it("answers 502 on upstream failure without caching it", async () => {
    books = fakeBookFetcher({ isbn: { "9782070612758": upstreamDown() } });
    state.container = buildContainer();
    const cookie = await sessionCookie();
    const response = await (
      await bookRoute()
    )(get("/api/covers/book?isbn=9782070612758", { cookie }));
    expect(response.status).toBe(502);
    expect(response.headers.get("retry-after")).toBe("300");
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ error: "provider_error" });
    const count = await testDb.db
      .selectFrom("cover_cache")
      .select(sql<string>`count(*)`.as("n"))
      .executeTakeFirstOrThrow();
    expect(Number(count.n)).toBe(0);
  });

  it("answers 429 once the user's miss budget is spent, while hits still pass", async () => {
    state.container = buildContainer(1);
    const cookie = await sessionCookie();
    const GET = await bookRoute();
    expect((await GET(get("/api/covers/book?isbn=9782070612758", { cookie }))).status).toBe(200);
    const limited = await GET(get("/api/covers/book?work=OL1W", { cookie }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(limited.headers.get("cache-control")).toBe("no-store");
    await expect(limited.json()).resolves.toEqual({ error: "rate_limited" });
    expect((await GET(get("/api/covers/book?isbn=9782070612758", { cookie }))).status).toBe(200);
    const otherUser = await sessionCookie("other@example.test");
    expect((await GET(get("/api/covers/book?work=OL1W", { cookie: otherUser }))).status).toBe(404);
  });

  it("stores no user identifier in cover_cache", async () => {
    const cookie = await sessionCookie();
    await (
      await bookRoute()
    )(get("/api/covers/book?isbn=9782070612758", { cookie }));
    const session = await state.container.sessions.validateSession(cookie.split("=")[1] ?? "");
    const columns = await sql<{ column_name: string }>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = ${testDb.schema} AND table_name = 'cover_cache'`.execute(testDb.db);
    expect(columns.rows.map((row) => row.column_name)).not.toContain("user_id");
    const rows = await testDb.db.selectFrom("cover_cache").select(["cache_key", "etag"]).execute();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(session?.userId ?? "missing");
    expect(rows[0]?.cache_key).toBe("book|isbn=9782070612758|s");
  });
});
