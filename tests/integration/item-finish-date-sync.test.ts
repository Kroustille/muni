import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as m0024 from "../../db/migrations/0024_item_finish_date";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import type { RemoteStore } from "@/application/ports/remote-store";
import { createSyncService } from "@/application/server/sync-service";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import { finishDatePatch } from "@/domain/item-finish";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

const USER = "10000000-0000-4000-8000-00000000f124";
const T0 = Date.parse("2026-12-10T10:00:00.000Z");

let testDb: TestDatabase;
let remote: RemoteStore;
let nextId = 0;

/** The HTTP sync routes without HTTP: JSON both ways, the PostgreSQL repository behind. */
function postgresRemote(db: TestDatabase["db"]): RemoteStore {
  let serverClock = T0;
  const sync = createSyncService({
    repository: createPostgresItemRepository(db),
    // Each write moves the pull cursor forward, as the real clock does.
    now: () => new Date((serverClock += 1_000)),
  });
  const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  return {
    push: async (items) => json(await sync.push(USER, json(items))),
    pull: async (since, limit) => json(await sync.pull(USER, since, limit)),
  };
}

type Device = { items: ItemUseCases; engine: SyncEngine; advance(ms: number): void };

function device(name: string): Device {
  const repository = new InMemoryItemRepository();
  let clock = T0;
  const items = createItemUseCases({
    repository,
    idGenerator: {
      newId: () => `30000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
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
    email: "finish-date@items.test",
    googleSub: null,
    createdAt: new Date(T0),
  });
  remote = postgresRemote(testDb.db);
});

afterAll(async () => {
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

describe("« Terminé quand ? » through sync and PostgreSQL", () => {
  it("carries a book's day and a film's « Je ne sais plus » to another device, then back", async () => {
    const a = device("device-a");
    const b = device("device-b");

    const book = await a.items.createItem("book", "L'Étranger", { status: "read" });
    await a.items.updateItem(
      book.id,
      finishDatePatch("book", { kind: "date", date: "2019-03-12" }, "2026-12-10"),
    );
    const film = await a.items.createItem("movie", "Le Mépris", {
      status: "watched",
      mediaKind: "film",
      watchedAt: "2026-12-10",
    });
    await a.items.updateItem(film.id, finishDatePatch("movie", { kind: "unknown" }, "2026-12-10"));
    await a.engine.run();

    const stored = await testDb.db
      .selectFrom("items")
      .select(["id", "finished_on", "finish_date_unknown", "watched_at"])
      .execute();
    expect(stored.find((row) => row.id === book.id)).toMatchObject({
      finished_on: "2019-03-12",
      finish_date_unknown: false,
    });
    expect(stored.find((row) => row.id === film.id)).toMatchObject({
      watched_at: null,
      finish_date_unknown: true,
    });

    await b.engine.run();
    expect((await b.items.getItem(book.id))?.finishedOn).toBe("2019-03-12");
    const filmOnB = await b.items.getItem(film.id);
    expect(filmOnB?.finishDateUnknown).toBe(true);
    expect(filmOnB?.watchedAt).toBeNull();

    // B changes its mind on both; A, which already has the rows, follows.
    b.advance(60_000);
    await b.items.updateItem(book.id, finishDatePatch("book", { kind: "unknown" }, "2026-12-10"));
    await b.items.updateItem(
      film.id,
      finishDatePatch("movie", { kind: "date", date: "2001-05-04" }, "2026-12-10"),
    );
    await b.engine.run();
    a.advance(120_000);
    await a.engine.run();

    const bookOnA = await a.items.getItem(book.id);
    expect(bookOnA?.finishedOn).toBeNull();
    expect(bookOnA?.finishDateUnknown).toBe(true);
    const filmOnA = await a.items.getItem(film.id);
    expect(filmOnA?.watchedAt).toBe("2001-05-04");
    expect(filmOnA?.finishDateUnknown).toBe(false);
  });

  it("rejects a finish day on a film at the database level", async () => {
    await expect(
      testDb.db
        .insertInto("items")
        .values({
          user_id: USER,
          id: "40000000-0000-4000-8000-000000000001",
          type: "movie",
          title: "Alien",
          created_at: new Date(T0).toISOString(),
          fields_updated_at: JSON.stringify({}),
          server_updated_at: new Date(T0).toISOString(),
          finished_on: "2019-03-12",
        })
        .execute(),
    ).rejects.toThrow(/items_finish_date/);
  });
});

describe("migration 0024_item_finish_date", () => {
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
        row("40000000-0000-4000-8000-000000000011", "book", "Dune", {
          status: "read",
          finished_on: "2019-03-12",
        }),
        row("40000000-0000-4000-8000-000000000012", "movie", "Alien", {
          status: "watched",
          finish_date_unknown: true,
        }),
        row("40000000-0000-4000-8000-000000000013", "shopping", "Pain", { checked: false }),
      ])
      .execute();

    await testDb.underSchemaLock(() => m0024.down(testDb.db));
    const columns = async () =>
      (
        await testDb.db
          .selectFrom("information_schema.columns")
          .select("column_name")
          .where("table_schema", "=", testDb.schema)
          .where("table_name", "=", "items")
          .execute()
      ).map((column) => column.column_name as string);
    expect(await columns()).not.toContain("finished_on");
    expect(await columns()).not.toContain("finish_date_unknown");
    expect(
      (await testDb.db.selectFrom("items").select("title").orderBy("title").execute()).map(
        (r) => r.title,
      ),
    ).toEqual(["Alien", "Dune", "Pain"]);

    // The previous release writes rows without the new columns while the new one deploys.
    await testDb.underSchemaLock(() => m0024.up(testDb.db));
    const rows = await testDb.db
      .selectFrom("items")
      .select(["title", "finished_on", "finish_date_unknown"])
      .orderBy("title")
      .execute();
    expect(rows).toEqual([
      { title: "Alien", finished_on: null, finish_date_unknown: false },
      { title: "Dune", finished_on: null, finish_date_unknown: false },
      { title: "Pain", finished_on: null, finish_date_unknown: false },
    ]);
    await testDb.db
      .insertInto("items")
      .values(row("40000000-0000-4000-8000-000000000014", "book", "Sans colonnes"))
      .execute();
  });
});
