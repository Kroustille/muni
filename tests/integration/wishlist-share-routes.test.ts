import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createShareTokenDeriver } from "@/adapters/node/share-token-deriver";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createPostgresWishlistReader } from "@/adapters/postgres/wishlist-reader";
import { createPostgresWishlistShareRepository } from "@/adapters/postgres/wishlist-share-repository";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { createSessionUseCases, type SessionUseCases } from "@/application/auth/sessions";
import type { CoverResult } from "@/application/covers/resolve-cover";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import type { WishlistReader } from "@/application/ports/wishlist-reader";
import type { WishlistShareRepository } from "@/application/ports/wishlist-share-repository";
import {
  createWishlistShareLimits,
  type WishlistShareLimits,
} from "@/application/server/wishlist-share-limits";
import {
  createWishlistShareService,
  type WishlistShareService,
} from "@/application/server/wishlist-share-service";
import { createSyncService, type SyncService } from "@/application/server/sync-service";
import { shareSecurityHeaders } from "@/composition/security-headers";
import type { CoverKey } from "@/domain/cover-key";
import { itemToWire, type Item, type ItemType } from "@/domain/item";
import type { ShareAnswer } from "@/domain/wishlist";

import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { PRIVATE_MARKERS, TEST_KEY_A, TEST_KEY_B } from "../unit/wishlist/fixtures";

/**
 * 018 share link end to end through the route handlers, with PostgreSQL behind (contracts/
 * wishlist-share-api.md § Tests): owner API, public page and covers, the disabled server, a
 * secret rotation, isolation, headers, uniform 404s, expiry, rate limits and the token's absence
 * from the database and the logs.
 */

const APP_URL = "http://localhost:3000";
const SAME_ORIGIN = { origin: "http://localhost:3000" };
const CROSS_ORIGIN = { origin: "https://evil.example" };
const COVER_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

type Container = {
  appUrl: string;
  trustProxy: boolean;
  sessions: SessionUseCases;
  sync: SyncService;
  wishlistShare: WishlistShareService;
  wishlistShareLimits: WishlistShareLimits;
};

const state = vi.hoisted(() => ({ container: null as unknown as Container }));

vi.mock("@/app/api/_lib/server-container", () => ({
  getServerContainer: () => state.container,
}));

let testDb: TestDatabase;
let sessions: SessionUseCases;
let clockMs: number;
let repoCalls: string[];
let coverCalls: { key: CoverKey; budgetKey: string }[];
let coverResult: CoverResult;
let logs: string[];

/** Counts every call of a port, to prove which answers never reach the database. */
function counted<T extends object>(target: T, prefix: string): T {
  return new Proxy(target, {
    get(object, property, receiver) {
      const value = Reflect.get(object, property, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        repoCalls.push(`${prefix}.${String(property)}`);
        return (value as (...a: unknown[]) => unknown).apply(object, args);
      };
    },
  });
}

/** The routes' container; `key: null` is a server without SHARE_LINK_SECRET. */
function buildContainer(key: Uint8Array | null = TEST_KEY_A): Container {
  const now = () => new Date(clockMs);
  const wishlistShare = createWishlistShareService({
    shares: counted<WishlistShareRepository>(
      createPostgresWishlistShareRepository(testDb.db),
      "shares",
    ),
    reader: counted<WishlistReader>(createPostgresWishlistReader(testDb.db), "reader"),
    deriver: key === null ? undefined : createShareTokenDeriver(key),
    hash: createTokenGenerator().hash,
    ids: { newId: randomUUID },
    now,
    appUrl: APP_URL,
    resolveCover: async (coverKey, budgetKey) => {
      coverCalls.push({ key: coverKey, budgetKey });
      return coverResult;
    },
  });
  return {
    appUrl: APP_URL,
    trustProxy: false,
    sessions,
    sync: createSyncService({
      repository: createPostgresItemRepository(testDb.db),
      now: () => new Date(),
    }),
    wishlistShare,
    wishlistShareLimits: createWishlistShareLimits(() => clockMs),
  };
}

// --- requests ---------------------------------------------------------------------------------

const ownerRoute = () => import("@/app/api/wishlist-share/route");
const pageRoute = () => import("@/app/envies/[token]/route");
const coverRoute = () => import("@/app/envies/[token]/cover/route");
const pushRoute = () => import("@/app/api/sync/push/route");

type Owner = { userId: string; cookie: string };

async function signIn(email: string): Promise<Owner> {
  const { userId, sessionToken } = await sessions.signInWithIdentity({ email });
  return { userId, cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` };
}

function ownerRequest(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  cookie: string | null,
  options: { body?: unknown; rawBody?: string; headers?: Record<string, string> } = {},
): Request {
  const headers: Record<string, string> = { ...options.headers };
  if (cookie !== null) headers.cookie = cookie;
  if (method !== "GET") Object.assign(headers, SAME_ORIGIN, options.headers);
  const body =
    method === "GET"
      ? undefined
      : (options.rawBody ??
        (options.body === undefined ? undefined : JSON.stringify(options.body)));
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${APP_URL}/api/wishlist-share`, { method, headers, body });
}

async function callOwner(request: Request): Promise<Response> {
  const route = await ownerRoute();
  return route[request.method as "GET" | "POST" | "PATCH" | "DELETE"](request);
}

async function createLink(owner: Owner, displayName = "Mes envies"): Promise<string> {
  const response = await callOwner(ownerRequest("POST", owner.cookie, { body: { displayName } }));
  expect(response.status).toBe(201);
  const answer = (await response.json()) as ShareAnswer;
  return answer.share?.url as string;
}

const tokenOf = (url: string) => url.split("/envies/")[1];

async function getPage(token: string, headers: Record<string, string> = {}): Promise<Response> {
  const { GET } = await pageRoute();
  return GET(new Request(`${APP_URL}/envies/${token}`, { headers }), {
    params: Promise.resolve({ token }),
  });
}

async function getCover(token: string, query: string): Promise<Response> {
  const { GET } = await coverRoute();
  return GET(new Request(`${APP_URL}/envies/${token}/cover?${query}`), {
    params: Promise.resolve({ token }),
  });
}

const headerRecord = (response: Response) => Object.fromEntries(response.headers.entries());
const expectedHeaders = (kind: "page" | "image") =>
  Object.fromEntries(
    shareSecurityHeaders(kind).map(({ key, value }) => [key.toLowerCase(), value]),
  );

// --- items, written the way devices write them ---------------------------------------------------

type Device = { items: ItemUseCases; push(item: Item): Promise<void> };

function device(owner: Owner): Device {
  const repository = new InMemoryItemRepository();
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: randomUUID },
    now: () => Date.now(),
  });
  return {
    items,
    async push(item) {
      const { POST } = await pushRoute();
      const response = await POST(
        new Request(`${APP_URL}/api/sync/push`, {
          method: "POST",
          headers: { cookie: owner.cookie, ...SAME_ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ items: [itemToWire(item)] }),
        }),
      );
      expect(response.status).toBe(200);
    },
  };
}

async function addItem(
  owner: Owner,
  type: ItemType,
  title: string,
  extra: Parameters<ItemUseCases["createItem"]>[2] = {},
): Promise<{ item: Item; device: Device }> {
  const phone = device(owner);
  const item = await phone.items.createItem(type, title, extra);
  await phone.push(item);
  return { item, device: phone };
}

// --- setup -----------------------------------------------------------------------------------

beforeAll(async () => {
  testDb = await createTestDatabase();
  sessions = createSessionUseCases({
    users: createPostgresUserRepository(testDb.db),
    sessions: createPostgresSessionRepository(testDb.db),
    tokens: createTokenGenerator(),
    ids: { newId: randomUUID },
    now: () => new Date(),
  });
});

afterAll(async () => {
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("wishlist_shares").execute();
  await testDb.db.deleteFrom("items").execute();
  clockMs = Date.parse("2026-12-10T10:00:00.000Z");
  repoCalls = [];
  coverCalls = [];
  coverResult = { status: "ok", contentType: "image/jpeg", bytes: COVER_BYTES, etag: "e" };
  logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "));
    });
  }
  state.container = buildContainer();
});

afterEach(() => {
  vi.restoreAllMocks();
});

let emailCounter = 0;
const freshEmail = (name: string) => `${name}-${++emailCounter}-${randomUUID()}@share.test`;

// --- owner API -------------------------------------------------------------------------------

describe("owner API /api/wishlist-share", () => {
  it("needs a session for every method", async () => {
    for (const method of ["GET", "POST", "PATCH", "DELETE"] as const) {
      const response = await callOwner(
        ownerRequest(method, null, { body: { displayName: "Mes envies" } }),
      );
      expect(response.status, method).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("refuses cross-origin writes but reads without an Origin check", async () => {
    const owner = await signIn(freshEmail("origin"));
    for (const method of ["POST", "PATCH", "DELETE"] as const) {
      const response = await callOwner(
        ownerRequest(method, owner.cookie, {
          body: { displayName: "Mes envies" },
          headers: CROSS_ORIGIN,
        }),
      );
      expect(response.status, method).toBe(403);
    }
    expect(await testDb.db.selectFrom("wishlist_shares").selectAll().execute()).toEqual([]);
    const read = await callOwner(ownerRequest("GET", owner.cookie, { headers: CROSS_ORIGIN }));
    expect(read.status).toBe(200);
    await expect(read.json()).resolves.toEqual({ available: true, share: null });
  });

  it("creates a link and gives the same URL to a second session, never the hash or the id", async () => {
    const email = freshEmail("owner");
    const phone = await signIn(email);
    const created = await callOwner(
      ownerRequest("POST", phone.cookie, { body: { displayName: " Mes envies " } }),
    );
    expect(created.status).toBe(201);
    expect(created.headers.get("cache-control")).toBe("no-store");
    expect(created.headers.get("access-control-allow-origin")).toBeNull();
    const answer = (await created.json()) as ShareAnswer;
    expect(answer).toEqual({
      available: true,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "active",
        url: expect.stringMatching(/^http:\/\/localhost:3000\/envies\/[A-Za-z0-9_-]{43}$/),
      },
    });

    const laptop = await signIn(email);
    const fromLaptop = await callOwner(ownerRequest("GET", laptop.cookie));
    expect(fromLaptop.headers.get("cache-control")).toBe("no-store");
    const text = await fromLaptop.text();
    expect((JSON.parse(text) as ShareAnswer).share?.url).toBe(answer.share?.url);

    const row = await testDb.db.selectFrom("wishlist_shares").selectAll().executeTakeFirstOrThrow();
    expect(text).not.toContain(row.token_hash);
    expect(text).not.toContain(row.id);
    expect(text).not.toContain(phone.userId);
  });

  it("validates the body", async () => {
    const owner = await signIn(freshEmail("body"));
    const invalidJson = await callOwner(ownerRequest("POST", owner.cookie, { rawBody: "{" }));
    expect(invalidJson.status).toBe(400);
    for (const body of [
      {},
      { displayName: "" },
      { displayName: 3 },
      { displayName: "x".repeat(61) },
    ]) {
      const response = await callOwner(ownerRequest("POST", owner.cookie, { body }));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({ error: "invalid_display_name" });
    }
    const renameNothing = await callOwner(
      ownerRequest("PATCH", owner.cookie, { body: { displayName: "Autre" } }),
    );
    expect(renameNothing.status).toBe(404);
    await expect(renameNothing.json()).resolves.toEqual({ error: "no_share" });
  });

  it("renames without changing the URL or the expiry, and stops idempotently", async () => {
    const owner = await signIn(freshEmail("rename"));
    const url = await createLink(owner);
    clockMs += 86_400_000;
    const renamed = await callOwner(
      ownerRequest("PATCH", owner.cookie, { body: { displayName: "Pour Noël" } }),
    );
    expect(renamed.status).toBe(200);
    const answer = (await renamed.json()) as ShareAnswer;
    expect(answer.share).toMatchObject({
      displayName: "Pour Noël",
      expiresAt: "2027-03-10T10:00:00.000Z",
      url,
    });
    for (let i = 0; i < 2; i += 1) {
      const stopped = await callOwner(ownerRequest("DELETE", owner.cookie));
      expect(stopped.status).toBe(204);
      expect(stopped.headers.get("cache-control")).toBe("no-store");
    }
    expect((await getPage(tokenOf(url))).status).toBe(404);
  });

  it("allows 10 creations per hour, then answers 429", async () => {
    const owner = await signIn(freshEmail("loop"));
    for (let i = 0; i < 10; i += 1) await createLink(owner, `Nom ${i}`);
    const eleventh = await callOwner(
      ownerRequest("POST", owner.cookie, { body: { displayName: "Encore" } }),
    );
    expect(eleventh.status).toBe(429);
    await expect(eleventh.json()).resolves.toEqual({ error: "rate_limited" });
    clockMs += 60 * 60 * 1000;
    await createLink(owner, "Une heure après");
  });
});

// --- public page -------------------------------------------------------------------------------

describe("public page /envies/{token}", () => {
  it("shows only the allowed fields of the owner's wishlisted books", async () => {
    const email = freshEmail("markers");
    const owner = await signIn(email);
    await addItem(owner, "book", "Veiller sur elle", {
      notOwned: true,
      author: "Jean-Baptiste Andrea",
      publisher: "L'Iconoclaste",
      publicationYear: 2023,
      isbn: "9782378803759",
      status: "read",
      rating: 5,
      recommendedBy: PRIVATE_MARKERS.recommendedBy,
      notes: PRIVATE_MARKERS.notes,
      tags: [PRIVATE_MARKERS.tags],
      loanedTo: PRIVATE_MARKERS.loanedTo,
      seriesName: PRIVATE_MARKERS.seriesName,
      synopsis: PRIVATE_MARKERS.synopsis,
    });
    await addItem(owner, "book", "Déjà chez moi", { notes: "MARQUEUR-POSSEDE" });
    await addItem(owner, "movie", "MARQUEUR-FILM", {
      mediaKind: "film",
      recommendedBy: "MARQUEUR-FILM-CONSEIL",
    });
    await addItem(owner, "shopping", "MARQUEUR-COURSES");
    const other = await signIn(freshEmail("other"));
    await addItem(other, "book", "MARQUEUR-AUTRE-COMPTE", { notOwned: true });

    const token = tokenOf(await createLink(owner, "Les envies de Sam"));
    const response = await getPage(token);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const html = await response.text();
    expect(html).toContain("<title>Les envies de Sam</title>");
    expect(html).toContain("<h2>Veiller sur elle</h2>");
    expect(html).toContain("Jean-Baptiste Andrea");
    expect(html).toContain("L&#39;Iconoclaste · 2023");
    expect(html).toContain("ISBN 9782378803759");
    expect(html).toContain("1 livre · ");
    for (const marker of [
      ...Object.values(PRIVATE_MARKERS),
      "MARQUEUR-POSSEDE",
      "Déjà chez moi",
      "MARQUEUR-FILM",
      "MARQUEUR-COURSES",
      "MARQUEUR-AUTRE-COMPTE",
      email,
      owner.userId,
    ]) {
      expect(html).not.toContain(marker);
    }
    const row = await testDb.db.selectFrom("wishlist_shares").selectAll().executeTakeFirstOrThrow();
    expect(html).not.toContain(row.id);
    expect(html).not.toContain(row.token_hash);
  });

  it("follows « Je l'ai » pushed through sync, and deletions", async () => {
    const owner = await signIn(freshEmail("gotit"));
    const { item, device: phone } = await addItem(owner, "book", "Le Mage du Kremlin", {
      notOwned: true,
    });
    const deleted = await addItem(owner, "book", "Supprimé bientôt", { notOwned: true });
    const token = tokenOf(await createLink(owner));
    expect(await (await getPage(token)).text()).toContain("Le Mage du Kremlin");

    await phone.push(await phone.items.updateItem(item.id, { notOwned: false }));
    await deleted.device.items.deleteItem(deleted.item.id);
    const gone = (await deleted.device.items.getItem(deleted.item.id)) as Item;
    expect(gone.deletedAt).not.toBeNull();
    await deleted.device.push(gone);

    const html = await (await getPage(token)).text();
    expect(html).not.toContain("Le Mage du Kremlin");
    expect(html).not.toContain("Supprimé bientôt");
    expect(html).toContain("0 livre · ");
  });

  it("answers a B session on A's link with the same anonymous page (cookies are never read)", async () => {
    const owner = await signIn(freshEmail("iso-a"));
    await addItem(owner, "book", "Le livre d'A", { notOwned: true });
    const token = tokenOf(await createLink(owner));
    const stranger = await signIn(freshEmail("iso-b"));
    const anonymous = await (await getPage(token)).text();
    const withCookie = await getPage(token, { cookie: stranger.cookie });
    expect(withCookie.headers.get("set-cookie")).toBeNull();
    expect(await withCookie.text()).toBe(anonymous);
  });

  it("sends the exact share headers on 200, 404, 405 and 429, and never a cookie", async () => {
    const owner = await signIn(freshEmail("headers"));
    const token = tokenOf(await createLink(owner));
    const page = expectedHeaders("page");

    const ok = await getPage(token);
    expect(headerRecord(ok)).toEqual({ ...page, "content-type": "text/html; charset=utf-8" });
    const missing = await getPage("x");
    expect(headerRecord(missing)).toEqual({ ...page, "content-type": "text/html; charset=utf-8" });
    const { POST } = await pageRoute();
    const notAllowed = await POST();
    expect(notAllowed.status).toBe(405);
    expect(headerRecord(notAllowed)).toEqual({ ...page, allow: "GET, HEAD" });

    for (let i = 0; i < 58; i += 1) await getPage(token);
    const limited = await getPage(token);
    expect(limited.status).toBe(429);
    expect(headerRecord(limited)).toEqual({
      ...page,
      "content-type": "text/html; charset=utf-8",
      "retry-after": "60",
    });
    expect(await limited.text()).toContain("Trop de visites d&#39;un coup.");
  });

  it("gives one byte-identical 404 for malformed, unknown, stopped, regenerated-away and expired tokens", async () => {
    const owner = await signIn(freshEmail("uniform"));
    const stoppedToken = tokenOf(await createLink(owner));
    await callOwner(ownerRequest("DELETE", owner.cookie));
    const oldToken = tokenOf(await createLink(owner));
    const regenerated = tokenOf(await createLink(owner, "Nouveau"));
    expect(regenerated).not.toBe(oldToken);
    const expiring = await signIn(freshEmail("expired"));
    const expiredToken = tokenOf(await createLink(expiring));
    clockMs = Date.parse("2027-03-10T10:00:00.000Z");

    const answers = [];
    for (const token of [
      "not-a-token",
      "A".repeat(42),
      "Z".repeat(43),
      stoppedToken,
      oldToken,
      expiredToken,
    ]) {
      const response = await getPage(token);
      answers.push({
        status: response.status,
        headers: headerRecord(response),
        body: await response.text(),
      });
    }
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(answers[0].status).toBe(404);
    expect(answers[0].body).toContain("Cette liste n&#39;existe pas ou n&#39;est plus partagée.");
  });

  it("is valid until the millisecond before its expiry", async () => {
    const owner = await signIn(freshEmail("boundary"));
    const token = tokenOf(await createLink(owner));
    clockMs = Date.parse("2027-03-10T10:00:00.000Z") - 1;
    expect((await getPage(token)).status).toBe(200);
    clockMs += 1;
    expect((await getPage(token)).status).toBe(404);
    const status = await callOwner(ownerRequest("GET", owner.cookie));
    expect(((await status.json()) as ShareAnswer).share).toMatchObject({ state: "expired" });
  });

  it("counts visits before any lookup: the 61st gets 429 without touching the database", async () => {
    const owner = await signIn(freshEmail("limit"));
    const token = tokenOf(await createLink(owner));
    for (let i = 0; i < 60; i += 1) expect((await getPage(token)).status).toBe(200);
    const callsBefore = repoCalls.length;
    expect((await getPage(token)).status).toBe(429);
    expect((await getPage("A".repeat(43))).status).toBe(429);
    expect(repoCalls.length).toBe(callsBefore);
    clockMs += 15 * 60 * 1000;
    expect((await getPage(token)).status).toBe(200);
  });

  it("renders 300 books quickly and 100 in a small page", async () => {
    const owner = await signIn(freshEmail("bench"));
    const phone = device(owner);
    const items: Item[] = [];
    for (let i = 0; i < 300; i += 1) {
      items.push(
        await phone.items.createItem("book", `Un titre de longueur moyenne numéro ${i}`, {
          notOwned: true,
          author: "Prénom Nom-Composé",
          publisher: "Éditions du Test",
          publicationYear: 2000 + (i % 25),
          isbn: "9782070612758",
        }),
      );
    }
    const { POST } = await pushRoute();
    const pushed = await POST(
      new Request(`${APP_URL}/api/sync/push`, {
        method: "POST",
        headers: { cookie: owner.cookie, ...SAME_ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ items: items.map((item) => itemToWire(item)) }),
      }),
    );
    expect(pushed.status).toBe(200);
    const token = tokenOf(await createLink(owner));
    await getPage(token); // warm-up: module load and first query plan
    const started = performance.now();
    const response = await getPage(token);
    const html = await response.text();
    expect(performance.now() - started).toBeLessThan(300);
    expect(html.match(/<li>/g)).toHaveLength(300);

    await testDb.db
      .deleteFrom("items")
      .where(
        "id",
        "in",
        items.slice(100).map((item) => item.id),
      )
      .execute();
    const hundred = await (await getPage(token)).text();
    expect(hundred.match(/<li>/g)).toHaveLength(100);
    expect(new TextEncoder().encode(hundred).length).toBeLessThan(60 * 1024);
  });
});

// --- covers ----------------------------------------------------------------------------------

describe("public covers /envies/{token}/cover", () => {
  it("serves only covers of listed books, on the share's budget, with the image headers", async () => {
    const owner = await signIn(freshEmail("covers"));
    await addItem(owner, "book", "Avec couverture", { notOwned: true, isbn: "9782070612758" });
    await addItem(owner, "book", "Chez moi", { isbn: "9782070360024" });
    const token = tokenOf(await createLink(owner));
    const shareId = (
      await testDb.db.selectFrom("wishlist_shares").select("id").executeTakeFirstOrThrow()
    ).id as string;
    const image = expectedHeaders("image");

    const ok = await getCover(token, "isbn=9782070612758&size=s");
    expect(ok.status).toBe(200);
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(COVER_BYTES);
    expect(headerRecord(ok)).toEqual({ ...image, "content-type": "image/jpeg" });
    expect(coverCalls).toEqual([
      { key: { kind: "book", isbn: "9782070612758", size: "s" }, budgetKey: `share:${shareId}` },
    ]);

    const notFound = await getPage("x");
    const notFoundBody = await notFound.text();
    for (const query of [
      "isbn=9782070360024&size=s", // owned, not on the list
      "isbn=9780000000002&size=s",
      "olcover=123&size=s",
      "",
    ]) {
      const response = await getCover(token, query);
      expect(response.status, query).toBe(404);
      expect(headerRecord(response)).toEqual({
        ...image,
        "content-type": "text/html; charset=utf-8",
      });
      expect(await response.text()).toBe(notFoundBody);
    }
    expect((await getCover("Z".repeat(43), "isbn=9782070612758&size=s")).status).toBe(404);
    expect(coverCalls).toHaveLength(1);

    coverResult = { status: "none" };
    expect((await getCover(token, "isbn=9782070612758&size=s")).status).toBe(404);
    coverResult = { status: "provider_error" };
    const failed = await getCover(token, "isbn=9782070612758&size=s");
    expect(failed.status).toBe(502);
    expect(headerRecord(failed)).toEqual({ ...image, "retry-after": "300" });
    expect(await failed.text()).toBe("");
    coverResult = { status: "rate_limited" };
    const budget = await getCover(token, "isbn=9782070612758&size=s");
    expect(budget.status).toBe(429);
    expect(headerRecord(budget)).toEqual({ ...image, "retry-after": "60" });
    expect(await budget.text()).toBe("");
  });

  it("limits cover requests per visitor before any lookup", async () => {
    const owner = await signIn(freshEmail("cover-limit"));
    await addItem(owner, "book", "Avec couverture", { notOwned: true, isbn: "9782070612758" });
    const token = tokenOf(await createLink(owner));
    for (let i = 0; i < 600; i += 1) state.container.wishlistShareLimits.cover.record("unknown");
    const callsBefore = repoCalls.length;
    const limited = await getCover(token, "isbn=9782070612758&size=s");
    expect(limited.status).toBe(429);
    expect(repoCalls.length).toBe(callsBefore);
  });
});

// --- disabled server, rotation, isolation, token at rest --------------------------------------

describe("server without SHARE_LINK_SECRET (SC-015)", () => {
  it("shows no URL, writes nothing, still stops sharing, and answers the uniform 404 without a query", async () => {
    const owner = await signIn(freshEmail("disabled"));
    await addItem(owner, "book", "Envie", { notOwned: true, isbn: "9782070612758" });
    const token = tokenOf(await createLink(owner));
    const before = await testDb.db.selectFrom("wishlist_shares").selectAll().execute();

    state.container = buildContainer(null);
    const status = await callOwner(ownerRequest("GET", owner.cookie));
    expect(await status.json()).toEqual({
      available: false,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "active",
      },
    });
    for (const method of ["POST", "PATCH"] as const) {
      const response = await callOwner(
        ownerRequest(method, owner.cookie, { body: { displayName: "Autre" } }),
      );
      expect(response.status, method).toBe(503);
      await expect(response.json()).resolves.toEqual({ error: "sharing_unavailable" });
    }
    expect(await testDb.db.selectFrom("wishlist_shares").selectAll().execute()).toEqual(before);

    repoCalls = [];
    const page = await getPage(token);
    const cover = await getCover(token, "isbn=9782070612758&size=s");
    expect(page.status).toBe(404);
    expect(cover.status).toBe(404);
    expect(repoCalls).toEqual([]);
    expect(await page.text()).toBe(await (await getPage("x")).text());

    expect((await callOwner(ownerRequest("DELETE", owner.cookie))).status).toBe(204);
    expect(await testDb.db.selectFrom("wishlist_shares").selectAll().execute()).toEqual([]);
  });
});

describe("secret rotation (SC-016)", () => {
  it("stops every old link until the owner regenerates it", async () => {
    const owner = await signIn(freshEmail("rotation"));
    await addItem(owner, "book", "Après rotation", { notOwned: true });
    const oldToken = tokenOf(await createLink(owner));

    state.container = buildContainer(TEST_KEY_B);
    expect((await getPage(oldToken)).status).toBe(404);
    const status = (await (
      await callOwner(ownerRequest("GET", owner.cookie))
    ).json()) as ShareAnswer;
    expect(status).toEqual({
      available: true,
      share: {
        displayName: "Mes envies",
        createdAt: "2026-12-10T10:00:00.000Z",
        expiresAt: "2027-03-10T10:00:00.000Z",
        state: "invalidated",
      },
    });
    const fresh = tokenOf(await createLink(owner));
    expect(fresh).not.toBe(oldToken);
    const page = await getPage(fresh);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Après rotation");
  });
});

describe("isolation between accounts (SC-011)", () => {
  it("never lets another account read, rename, regenerate or stop a link", async () => {
    const alice = await signIn(freshEmail("alice"));
    await addItem(alice, "book", "Le livre d'Alice", { notOwned: true });
    const aliceUrl = await createLink(alice, "Alice");
    const bob = await signIn(freshEmail("bob"));

    const bobStatus = await callOwner(ownerRequest("GET", bob.cookie));
    await expect(bobStatus.json()).resolves.toEqual({ available: true, share: null });
    const bobRename = await callOwner(
      ownerRequest("PATCH", bob.cookie, { body: { displayName: "Piraté" } }),
    );
    expect(bobRename.status).toBe(404);
    expect((await callOwner(ownerRequest("DELETE", bob.cookie))).status).toBe(204);
    const bobUrl = await createLink(bob, "Bob");
    expect(bobUrl).not.toBe(aliceUrl);

    const alicePage = await (await getPage(tokenOf(aliceUrl))).text();
    expect(alicePage).toContain("<title>Alice</title>");
    expect(alicePage).toContain("Le livre d&#39;Alice");
    const bobPage = await (await getPage(tokenOf(bobUrl))).text();
    expect(bobPage).not.toContain("Alice");
    const aliceStatus = (await (
      await callOwner(ownerRequest("GET", alice.cookie))
    ).json()) as ShareAnswer;
    expect(aliceStatus.share?.url).toBe(aliceUrl);
  });
});

describe("the token at rest (SC-009)", () => {
  it("is in no database column and no log line after create, reads, a visit and a regenerate", async () => {
    const owner = await signIn(freshEmail("at-rest"));
    await addItem(owner, "book", "Envie", { notOwned: true, isbn: "9782070612758" });
    const tokens = [tokenOf(await createLink(owner))];
    for (let i = 0; i < 3; i += 1) await callOwner(ownerRequest("GET", owner.cookie));
    await getPage(tokens[0]);
    await getCover(tokens[0], "isbn=9782070612758&size=s");
    tokens.push(tokenOf(await createLink(owner, "Régénéré")));
    await callOwner(ownerRequest("GET", owner.cookie));
    await getPage(tokens[1]);

    const rows = await testDb.db.selectFrom("wishlist_shares").selectAll().execute();
    const stored = JSON.stringify(rows);
    for (const token of tokens) {
      expect(stored).not.toContain(token);
      expect(logs.join("\n")).not.toContain(token);
    }
  });

  it("logs an unexpected failure with the path redacted", async () => {
    const owner = await signIn(freshEmail("failure"));
    const token = tokenOf(await createLink(owner));
    const broken = buildContainer();
    state.container = {
      ...broken,
      wishlistShare: {
        ...broken.wishlistShare,
        resolvePublic: async () => {
          throw new Error(`database exploded near ${token}`);
        },
      },
    };
    const response = await getPage(token);
    expect(response.status).toBe(500);
    expect(headerRecord(response)).toEqual(expectedHeaders("page"));
    expect(logs.some((line) => line.includes("share route error"))).toBe(true);
    expect(logs.join("\n")).toContain("/envies/…");
    expect(logs.join("\n")).not.toContain(token);
  });
});
