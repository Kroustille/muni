import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as m0025 from "../../db/migrations/0025_item_wishlist";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import type { RemoteStore } from "@/application/ports/remote-store";
import { createSyncService, type SyncService } from "@/application/server/sync-service";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import { itemToWire, type ItemWire } from "@/domain/item";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

const USER = "10000000-0000-4000-8000-00000000f125";
const T0 = Date.parse("2026-12-10T10:00:00.000Z");

let testDb: TestDatabase;
let sync: SyncService;
let remote: RemoteStore;
let nextId = 0;

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The HTTP sync routes without HTTP: JSON both ways, the PostgreSQL repository behind. */
function postgresRemote(db: TestDatabase["db"]): { sync: SyncService; remote: RemoteStore } {
  let serverClock = T0;
  const service = createSyncService({
    repository: createPostgresItemRepository(db),
    now: () => new Date((serverClock += 1_000)),
  });
  return {
    sync: service,
    remote: {
      push: async (items) => json(await service.push(USER, json(items))),
      pull: async (since, limit) => json(await service.pull(USER, since, limit)),
    },
  };
}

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
    remote,
    items,
    pullLimit: 100,
    now: () => clock,
    sleep: async () => undefined,
  });
  return { items, engine, advance: (ms) => (clock += ms) };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  await createPostgresUserRepository(testDb.db).create({
    id: USER,
    email: "wishlist@items.test",
    googleSub: null,
    createdAt: new Date(T0),
  });
  ({ sync, remote } = postgresRemote(testDb.db));
});

afterAll(async () => {
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

const storedNotOwned = async (id: string) =>
  (
    await testDb.db
      .selectFrom("items")
      .select("not_owned")
      .where("id", "=", id)
      .executeTakeFirstOrThrow()
  ).not_owned;

describe("« Pas encore chez moi » through sync and PostgreSQL", () => {
  it("carries the mention to another device, and « Je l'ai » back", async () => {
    const a = device("device-a");
    const b = device("device-b");

    const book = await a.items.createItem("book", "Veiller sur elle", {
      status: "read",
      recommendedBy: "Camille",
    });
    await a.items.updateItem(book.id, { notOwned: true });
    await a.engine.run();
    expect(await storedNotOwned(book.id)).toBe(true);

    await b.engine.run();
    const onB = await b.items.getItem(book.id);
    expect(onB?.notOwned).toBe(true);
    expect(onB?.status).toBe("read");

    // « Je l'ai » on B, later than A's stamp, wins everywhere.
    b.advance(60_000);
    await b.items.updateItem(book.id, { notOwned: false });
    await b.engine.run();
    expect(await storedNotOwned(book.id)).toBe(false);
    a.advance(120_000);
    await a.engine.run();
    expect((await a.items.getItem(book.id))?.notOwned).toBe(false);
    expect((await a.items.getItem(book.id))?.recommendedBy).toBe("Camille");
  });

  it("keeps the stored mention when an older client pushes the row without the key", async () => {
    const a = device("device-a");
    const book = await a.items.createItem("book", "Dune");
    await a.items.updateItem(book.id, { notOwned: true });
    await a.engine.run();

    const stored = (await a.items.getItem(book.id))!;
    const older = json(itemToWire({ ...stored, title: "Dune (poche)" })) as Record<string, unknown>;
    delete older.not_owned;
    const stamps = { ...(older.fields_updated_at as Record<string, string>) };
    delete stamps.not_owned;
    stamps.title = "9999999999999-0-device-old";
    older.fields_updated_at = stamps;

    const [merged] = await sync.push(USER, [older as ItemWire]);
    expect(merged?.not_owned).toBe(true);
    expect(await storedNotOwned(book.id)).toBe(true);
    const row = await testDb.db
      .selectFrom("items")
      .select("title")
      .where("id", "=", book.id)
      .executeTakeFirstOrThrow();
    expect(row.title).toBe("Dune (poche)");
  });

  it("rejects a film carrying the mention", async () => {
    const a = device("device-a");
    const film = await a.items.createItem("movie", "Alien", { mediaKind: "film" });
    const wire = { ...json(itemToWire(film)), not_owned: true };
    // The push route answers 422 for a SyncValidationError.
    await expect(sync.push(USER, [wire as ItemWire])).rejects.toMatchObject({
      name: "SyncValidationError",
      rowErrors: [
        expect.objectContaining({
          id: film.id,
          message: expect.stringContaining("notOwned must be false outside wishlist types"),
        }),
      ],
    });
  });

  it("rejects a non-book with the mention at the database level", async () => {
    await expect(
      testDb.db
        .insertInto("items")
        .values({
          user_id: USER,
          id: "41000000-0000-4000-8000-000000000001",
          type: "movie",
          title: "Alien",
          created_at: new Date(T0).toISOString(),
          fields_updated_at: JSON.stringify({}),
          server_updated_at: new Date(T0).toISOString(),
          not_owned: true,
        })
        .execute(),
    ).rejects.toThrow(/items_wishlist_types/);
  });
});

describe("migration 0025_item_wishlist", () => {
  // Down and up each wait for the shared schema lock, which every other integration file takes to
  // migrate its own schema: under a full parallel run the wait alone can pass the 5 s default.
  it("goes down and up again on a table with rows, keeping them", { timeout: 30_000 }, async () => {
    const at = new Date(T0).toISOString();
    const row = (id: string, type: string, title: string, extra: Record<string, unknown> = {}) => ({
      user_id: USER,
      id,
      type,
      title,
      created_at: at,
      fields_updated_at: JSON.stringify({}),
      server_updated_at: at,
      ...extra,
    });
    await testDb.db
      .insertInto("items")
      .values([
        row("41000000-0000-4000-8000-000000000011", "book", "Dune", { not_owned: true }),
        row("41000000-0000-4000-8000-000000000012", "movie", "Alien", { status: "watched" }),
      ])
      .execute();
    await testDb.db
      .insertInto("wishlist_shares")
      .values({
        user_id: USER,
        id: "42000000-0000-4000-8000-000000000001",
        token_hash: "a".repeat(64),
        display_name: "Mes envies de lecture",
        created_at: at,
        expires_at: new Date(Date.parse(at) + 1000).toISOString(),
      })
      .execute();

    await testDb.underSchemaLock(() => m0025.down(testDb.db));
    const columns = async () =>
      (
        await testDb.db
          .selectFrom("information_schema.columns")
          .select("column_name")
          .where("table_schema", "=", testDb.schema)
          .where("table_name", "=", "items")
          .execute()
      ).map((column) => column.column_name as string);
    const tables = async () =>
      (
        await testDb.db
          .selectFrom("information_schema.tables")
          .select("table_name")
          .where("table_schema", "=", testDb.schema)
          .execute()
      ).map((table) => table.table_name as string);
    expect(await columns()).not.toContain("not_owned");
    expect(await tables()).not.toContain("wishlist_shares");
    expect(
      (await testDb.db.selectFrom("items").select("title").orderBy("title").execute()).map(
        (r) => r.title,
      ),
    ).toEqual(["Alien", "Dune"]);

    // The previous release writes rows without the new column while the new one deploys.
    await testDb.underSchemaLock(() => m0025.up(testDb.db));
    const rows = await testDb.db
      .selectFrom("items")
      .select(["title", "not_owned"])
      .orderBy("title")
      .execute();
    expect(rows).toEqual([
      { title: "Alien", not_owned: false },
      { title: "Dune", not_owned: false },
    ]);
    await testDb.db
      .insertInto("items")
      .values(row("41000000-0000-4000-8000-000000000014", "book", "Sans colonne"))
      .execute();
    expect(await tables()).toContain("wishlist_shares");
  });
});

describe("wishlist_shares constraints", () => {
  const share = (overrides: Record<string, unknown> = {}) => ({
    user_id: USER,
    id: "42000000-0000-4000-8000-000000000002",
    token_hash: "b".repeat(64),
    display_name: "Mes envies de lecture",
    created_at: new Date(T0).toISOString(),
    expires_at: new Date(T0 + 1000).toISOString(),
    ...overrides,
  });

  beforeEach(async () => {
    await testDb.db.deleteFrom("wishlist_shares").execute();
  });

  it("holds one link per account", async () => {
    await testDb.db.insertInto("wishlist_shares").values(share()).execute();
    await expect(
      testDb.db
        .insertInto("wishlist_shares")
        .values(share({ id: "42000000-0000-4000-8000-000000000003", token_hash: "c".repeat(64) }))
        .execute(),
    ).rejects.toThrow(/wishlist_shares_user_key/);
  });

  it.each([
    ["a hash that is not SHA-256 hex", { token_hash: "not-a-hash" }, /token_hash_format/],
    ["a blank display name", { display_name: "   " }, /wishlist_shares_display_name/],
    ["a display name over 60 characters", { display_name: "a".repeat(61) }, /display_name/],
    ["an expiry before creation", { expires_at: new Date(T0).toISOString() }, /expiry/],
  ])("rejects %s", async (_, overrides, error) => {
    await expect(
      testDb.db.insertInto("wishlist_shares").values(share(overrides)).execute(),
    ).rejects.toThrow(error);
  });
});
