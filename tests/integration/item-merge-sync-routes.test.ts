import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createHttpRemoteStore } from "@/adapters/http/remote-store";
import { createUuidIdGenerator } from "@/adapters/browser/id-generator";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { SESSION_COOKIE_NAME } from "@/app/api/_lib/auth-cookies";
import { resetServerContainer } from "@/app/api/_lib/server-container";
import { GET as pullRoute } from "@/app/api/sync/pull/route";
import { POST as pushRoute } from "@/app/api/sync/push/route";
import { createSessionUseCases } from "@/application/auth/sessions";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import { recordRecipeCooked } from "@/application/recipes/record-cooked";
import { createSyncService } from "@/application/server/sync-service";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import type { ServerContainer } from "@/composition/server";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/**
 * Two devices of one person sync through the real `/api/sync/push` and `/api/sync/pull` route
 * handlers, the server's item merge and PostgreSQL: a field changed on one device reaches the
 * other even when that one pushed its own edits made on a stale copy.
 */

const APP_URL = "http://muni.test";
const T0 = Date.parse("2026-12-10T10:00:00.000Z");

let testDb: TestDatabase;
let sessionToken: string;
let nextId = 0;

/** A fetch that hands each request to its route handler, signed in as the test person. */
const routesFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const headers = new Headers(init?.headers);
  headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
  headers.set("origin", APP_URL);
  const request = new Request(url, { method: init?.method ?? "GET", headers, body: init?.body });
  if (url.pathname === "/api/sync/push") return pushRoute(request);
  if (url.pathname === "/api/sync/pull") return pullRoute(request);
  throw new Error(`No route for ${url.pathname}`);
};

type Device = { items: ItemUseCases; engine: SyncEngine; advance(ms: number): void };

function device(name: string): Device {
  const repository = new InMemoryItemRepository();
  let clock = T0;
  const items = createItemUseCases({
    repository,
    idGenerator: {
      newId: () => `31000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
    },
    now: () => clock,
  });
  void repository.meta.set("deviceId", name);
  const engine = createSyncEngine({
    repository,
    remote: createHttpRemoteStore({ fetch: routesFetch, baseUrl: APP_URL }),
    items,
    pullLimit: 100,
    now: () => clock,
    sleep: async () => undefined,
  });
  return { items, engine, advance: (ms) => (clock += ms) };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  const sessions = createSessionUseCases({
    users: createPostgresUserRepository(testDb.db),
    sessions: createPostgresSessionRepository(testDb.db),
    tokens: createTokenGenerator(),
    ids: createUuidIdGenerator(),
    now: () => new Date(),
  });
  let serverClock = T0;
  const sync = createSyncService({
    repository: createPostgresItemRepository(testDb.db),
    // Each write moves the pull cursor forward, as the real clock does between requests.
    now: () => new Date((serverClock += 1_000)),
  });
  // The routes read only these three from the container.
  resetServerContainer({ appUrl: APP_URL, sessions, sync } as unknown as ServerContainer);
  sessionToken = (await sessions.signInWithIdentity({ email: "merge@items.test" })).sessionToken;
});

afterAll(async () => {
  resetServerContainer();
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

describe("item merge through the sync routes and PostgreSQL", () => {
  it("brings tags, pages read and cooks made on device B to device A, which pushed its own edits meanwhile", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const book = await a.items.createItem("book", "La Peste", { status: "reading" });
    const recipe = await a.items.createRecipe("Ratatouille");
    await a.engine.run();
    await b.engine.run();

    b.advance(60_000);
    await b.items.updateItem(book.id, { tags: ["poche", "à offrir"], pagesRead: 120 });
    await recordRecipeCooked(b.items, { itemId: recipe.id, cookedOn: "2026-12-01" });
    await b.engine.run();

    // Device A edits its stale copy, then syncs: its push must not revert device B's fields.
    a.advance(120_000);
    await a.items.updateItem(book.id, { notes: "Relu cet été" });
    await recordRecipeCooked(a.items, { itemId: recipe.id, cookedOn: "2026-12-02" });
    await a.engine.run();
    await b.engine.run();

    for (const items of [a.items, b.items]) {
      expect(await items.getItem(book.id)).toMatchObject({
        tags: ["poche", "à offrir"],
        pagesRead: 120,
        notes: "Relu cet été",
      });
      expect((await items.getItem(recipe.id))?.cookedDates).toEqual(["2026-12-01", "2026-12-02"]);
    }
    const stored = await testDb.db
      .selectFrom("items")
      .select(["id", "tags", "pages_read", "notes", "cooked_dates"])
      .orderBy("title")
      .execute();
    expect(stored).toMatchObject([
      { id: book.id, tags: ["poche", "à offrir"], pages_read: 120, notes: "Relu cet été" },
      { id: recipe.id, cooked_dates: ["2026-12-01", "2026-12-02"] },
    ]);
  });

  it("keeps the later of two concurrent edits of the same field on both devices", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const book = await a.items.createItem("book", "L'Étranger", { status: "reading" });
    await a.engine.run();
    await b.engine.run();

    a.advance(60_000);
    await a.items.updateItem(book.id, { tags: ["polar"], pagesRead: 200 });
    b.advance(90_000);
    await b.items.updateItem(book.id, { tags: ["roman"] });
    await b.engine.run();
    await a.engine.run();
    await b.engine.run();

    for (const items of [a.items, b.items]) {
      expect(await items.getItem(book.id)).toMatchObject({ tags: ["roman"], pagesRead: 200 });
    }
  });
});
