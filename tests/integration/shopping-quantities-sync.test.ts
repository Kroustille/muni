import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as shoppingQuantitiesMigration from "../../db/migrations/0032_shopping_quantities";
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
import { createSyncService } from "@/application/server/sync-service";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import { itemToWire, newItem, type ItemWire } from "@/domain/item";
import {
  shoppingQuantityOf,
  shoppingQuantityPatch,
  shoppingQuantityStamp,
} from "@/domain/shopping/item-quantity";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { ServerContainer } from "@/composition/server";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/**
 * 025 (plan § Testing strategy, T2522): a shopping line's structured quantity travels on the items
 * channel through the real `/api/sync/push` and `/api/sync/pull` routes, the server merge and
 * PostgreSQL. Number, unit, précision and the legacy text are one group with one stamp, so two
 * devices converge on one write's quantity, never a mix; an older build's push keeps the server's
 * fields, and its later text edit is read as a whole; the push validation and the database refuse
 * what is out of place.
 */

const APP_URL = "http://muni.test";
const T0 = Date.parse("2026-12-18T09:00:00.000Z");

let testDb: TestDatabase;
const tokens: Record<string, string> = {};
let nextId = 0;
const newId = (prefix: string) =>
  `${prefix}-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`;

function routesFetch(account: string): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${tokens[account]}`);
    headers.set("origin", APP_URL);
    const request = new Request(url, { method: init?.method ?? "GET", headers, body: init?.body });
    if (url.pathname === "/api/sync/push") return pushRoute(request);
    if (url.pathname === "/api/sync/pull") return pullRoute(request);
    throw new Error(`No route for ${url.pathname}`);
  };
}

type Device = { items: ItemUseCases; engine: SyncEngine; advance(ms: number): void };

function device(name: string): Device {
  const repository = new InMemoryItemRepository();
  let clock = T0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => newId("25200000") },
    now: () => clock,
  });
  void repository.meta.set("deviceId", name);
  const engine = createSyncEngine({
    repository,
    remote: createHttpRemoteStore({ fetch: routesFetch("owner"), baseUrl: APP_URL }),
    items,
    pullLimit: 100,
    now: () => clock,
    sleep: async () => undefined,
  });
  return { items, engine, advance: (ms) => (clock += ms) };
}

async function pushRaw(rows: unknown[]): Promise<Response> {
  return routesFetch("owner")(`${APP_URL}/api/sync/push`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: rows }),
  });
}

async function pullAll(): Promise<ItemWire[]> {
  const response = await routesFetch("owner")(`${APP_URL}/api/sync/pull?limit=100`);
  return ((await response.json()) as { items: ItemWire[] }).items;
}

function wireOf(type: "shopping" | "book", overrides: Record<string, unknown> = {}): ItemWire {
  const wire = itemToWire(
    newItem({
      id: newId("25300000"),
      type,
      title: type === "shopping" ? "Pommes" : "Dune",
      createdAt: new Date(T0).toISOString(),
    }),
  );
  return {
    ...wire,
    fields_updated_at: { title: "1797584400000-0-raw" },
    ...overrides,
  } as ItemWire;
}

const quantity = (hundredths: number, unit: ShoppingQuantity["unit"], note: string | null = null) =>
  ({ hundredths, unit, note }) satisfies ShoppingQuantity;

/** Every device agrees on the row and reads `expected` from it. */
async function expectConverged(id: string, devices: Device[], expected: ShoppingQuantity) {
  const [first, ...others] = await Promise.all(devices.map((d) => d.items.getItem(id)));
  expect(shoppingQuantityOf(first!)).toEqual(expected);
  for (const other of others) expect(other).toEqual(first);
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
    now: () => new Date((serverClock += 1_000)),
  });
  resetServerContainer({ appUrl: APP_URL, sessions, sync } as unknown as ServerContainer);
  tokens.owner = (
    await sessions.signInWithIdentity({ email: "courses@quantites.test" })
  ).sessionToken;
});

afterAll(async () => {
  resetServerContainer();
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

describe("shopping quantities through the sync routes and PostgreSQL", () => {
  it("carries the group to another device and back", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const line = await a.items.createItem(
      "shopping",
      "Pommes",
      shoppingQuantityPatch(quantity(250, "kg", "bio")),
    );
    await a.engine.run();

    const [stored] = await testDb.db
      .selectFrom("items")
      .select(["quantity_hundredths", "quantity_unit", "quantity_note", "quantity"])
      .execute();
    expect(stored).toEqual({
      quantity_hundredths: 250,
      quantity_unit: "kg",
      quantity_note: "bio",
      quantity: "2,5\u00a0kg · bio",
    });

    await b.engine.run();
    expect(await b.items.getItem(line.id)).toEqual(await a.items.getItem(line.id));

    b.advance(60_000);
    await b.items.updateItem(line.id, shoppingQuantityPatch(quantity(300, "kg", "bio")));
    await b.engine.run();
    await a.engine.run();
    await expectConverged(line.id, [a, b], quantity(300, "kg", "bio"));

    // Back to the default: the server leaves the null keys out.
    b.advance(60_000);
    await b.items.updateItem(line.id, shoppingQuantityPatch(quantity(100, "piece")));
    await b.engine.run();
    await a.engine.run();
    await expectConverged(line.id, [a, b], quantity(100, "piece"));
    const [pulled] = await pullAll();
    for (const key of ["quantity_hundredths", "quantity_unit", "quantity_note"]) {
      expect(pulled).not.toHaveProperty(key);
    }
  });

  it("converges on one write's quantity when two devices edit offline (FR-030)", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const line = await a.items.createItem(
      "shopping",
      "Farine",
      shoppingQuantityPatch(quantity(100, "kg")),
    );
    await a.engine.run();
    await b.engine.run();

    // A changes the number only (2 kg); B, later, changes the unit and the number (500 g).
    a.advance(30_000);
    await a.items.updateItem(line.id, { quantityHundredths: 200 });
    b.advance(60_000);
    await b.items.updateItem(line.id, shoppingQuantityPatch(quantity(50_000, "g")));
    await a.engine.run();
    await b.engine.run();
    await a.engine.run();

    await expectConverged(line.id, [a, b], quantity(50_000, "g"));
    const converged = (await a.items.getItem(line.id))!;
    expect(converged.quantity).toBe("500\u00a0g");
    expect(converged.quantityHundredths).toBe(50_000);
  });

  it("never mixes a unit from one write with a number from the other", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const line = await a.items.createItem(
      "shopping",
      "Lait",
      shoppingQuantityPatch(quantity(100, "l")),
    );
    await a.engine.run();
    await b.engine.run();

    // B (earlier) changes only the unit with a form save; A (later) changes only the number.
    b.advance(30_000);
    await b.items.updateItem(line.id, {
      quantityHundredths: 100,
      quantityUnit: "cl",
      quantityNote: null,
      quantity: line.quantity,
    });
    a.advance(60_000);
    await a.items.updateItem(line.id, { quantityHundredths: 200 });
    await b.engine.run();
    await a.engine.run();
    await b.engine.run();

    await expectConverged(line.id, [a, b], quantity(200, "l"));
  });

  it("keeps the structured quantity when an older build pushes the line without the keys", async () => {
    const a = device("device-a");
    const line = await a.items.createItem(
      "shopping",
      "Lait",
      shoppingQuantityPatch(quantity(200, "l")),
    );
    await a.engine.run();
    const [stored] = await pullAll();

    // The older build read the row without the keys and their stamps, then checked the line.
    const { quantity_hundredths, quantity_unit, quantity_note, ...older } = stored!;
    void quantity_hundredths;
    void quantity_unit;
    void quantity_note;
    const stamps = { ...older.fields_updated_at };
    delete stamps.quantity_hundredths;
    delete stamps.quantity_unit;
    delete stamps.quantity_note;
    const response = await pushRaw([
      {
        ...older,
        checked: true,
        fields_updated_at: { ...stamps, checked: `${T0 + 600_000}-0-older-build` },
      },
    ]);
    expect(response.status).toBe(200);

    const [row] = await testDb.db
      .selectFrom("items")
      .select(["checked", "quantity_hundredths", "quantity_unit", "quantity", "fields_updated_at"])
      .where("id", "=", line.id)
      .execute();
    expect(row).toMatchObject({
      checked: true,
      quantity_hundredths: 200,
      quantity_unit: "l",
      quantity: "2\u00a0L",
    });
    expect(row!.fields_updated_at).toHaveProperty("quantity_hundredths");

    await a.engine.run();
    expect(shoppingQuantityOf((await a.items.getItem(line.id))!)).toEqual(quantity(200, "l"));
  });

  it("reads an older build's later text edit as a whole (US5-3)", async () => {
    const a = device("device-a");
    const line = await a.items.createItem(
      "shopping",
      "Oranges",
      shoppingQuantityPatch(quantity(200, "kg")),
    );
    await a.engine.run();
    const [stored] = await pullAll();

    // The older build only knows the text: it writes « 3 filets » later.
    const { quantity_hundredths, quantity_unit, quantity_note, ...older } = stored!;
    void quantity_hundredths;
    void quantity_unit;
    void quantity_note;
    const stamps = { ...older.fields_updated_at };
    delete stamps.quantity_hundredths;
    delete stamps.quantity_unit;
    delete stamps.quantity_note;
    const textStamp = `${T0 + 600_000}-0-older-build`;
    expect(
      (
        await pushRaw([
          { ...older, quantity: "3 filets", fields_updated_at: { ...stamps, quantity: textStamp } },
        ])
      ).status,
    ).toBe(200);

    await a.engine.run();
    const read = (await a.items.getItem(line.id))!;
    expect(read).toMatchObject({
      quantityHundredths: 200,
      quantityUnit: "kg",
      quantity: "3 filets",
    });
    expect(shoppingQuantityOf(read)).toEqual(quantity(300, "piece", "filets"));
    expect(shoppingQuantityStamp(read)).toBe(textStamp);

    // The next 025 write makes the group whole again from what D5 read.
    a.advance(700_000);
    const saved = await a.items.updateItem(line.id, { quantityUnit: "kg" });
    expect(saved).toMatchObject({
      quantityHundredths: 300,
      quantityUnit: "kg",
      quantityNote: "filets",
      quantity: "3\u00a0kg · filets",
    });
  });

  it.each([
    [
      "a book with a number and a unit",
      () => wireOf("book", { quantity_hundredths: 200, quantity_unit: "g" }),
    ],
    ["a book with a précision", () => wireOf("book", { quantity_note: "bio" })],
    ["a number without a unit", () => wireOf("shopping", { quantity_hundredths: 200 })],
    ["a unit without a number", () => wireOf("shopping", { quantity_unit: "kg" })],
    ["a number of 0", () => wireOf("shopping", { quantity_hundredths: 0, quantity_unit: "kg" })],
    [
      "a number above 9999",
      () => wireOf("shopping", { quantity_hundredths: 1_000_000, quantity_unit: "kg" }),
    ],
    [
      "a number that is not whole hundredths",
      () => wireOf("shopping", { quantity_hundredths: 1.5, quantity_unit: "kg" }),
    ],
    [
      "an unknown unit",
      () => wireOf("shopping", { quantity_hundredths: 200, quantity_unit: "lb" }),
    ],
    ["a blank précision", () => wireOf("shopping", { quantity_note: " " })],
  ])("refuses %s with 422", async (_name, row) => {
    const response = await pushRaw([row()]);
    expect(response.status).toBe(422);
    expect(await testDb.db.selectFrom("items").select("id").execute()).toEqual([]);
  });

  it("accepts a line at the default with a précision", async () => {
    const response = await pushRaw([
      wireOf("shopping", { quantity: "1 · bio", quantity_note: "bio" }),
    ]);
    expect(response.status).toBe(200);
  });
});

describe("database checks (items_shopping_quantity_fields)", () => {
  const at = new Date(T0).toISOString();
  const row = async (type: string, extra: Record<string, unknown>) => {
    const user = await testDb.db
      .selectFrom("users")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    return {
      user_id: user.id,
      id: newId("25400000"),
      type,
      title: "Titre",
      created_at: at,
      fields_updated_at: JSON.stringify({}),
      server_updated_at: at,
      ...extra,
    };
  };

  it.each([
    ["a book with a number", "book", { quantity_hundredths: 200, quantity_unit: "g" }],
    ["a recipe with a précision", "recipe", { quantity_note: "bio" }],
    ["a number without a unit", "shopping", { quantity_hundredths: 200 }],
    ["a unit without a number", "shopping", { quantity_unit: "g" }],
    ["a number of 0", "shopping", { quantity_hundredths: 0, quantity_unit: "g" }],
    ["a number above 9999", "shopping", { quantity_hundredths: 999_901, quantity_unit: "g" }],
    ["an unknown unit", "shopping", { quantity_hundredths: 200, quantity_unit: "L" }],
  ])("rejects %s", async (_name, type, extra) => {
    await expect(
      testDb.db
        .insertInto("items")
        .values(await row(type, extra))
        .execute(),
    ).rejects.toThrow(/items_shopping_quantity_fields/);
  });

  it("accepts a shopping line with the three fields, and one with the précision alone", async () => {
    await testDb.db
      .insertInto("items")
      .values([
        await row("shopping", {
          quantity_hundredths: 999_900,
          quantity_unit: "piece",
          quantity_note: "bio",
          quantity: "9999 · bio",
        }),
        await row("shopping", { quantity_note: "bio", quantity: "1 · bio" }),
      ])
      .execute();
    expect(await testDb.db.selectFrom("items").select("id").execute()).toHaveLength(2);
  });
});

describe("migration 0032_shopping_quantities", () => {
  it("goes down and up again with pre-025 rows untouched", { timeout: 30_000 }, async () => {
    const at = new Date(T0).toISOString();
    const user = await testDb.db
      .selectFrom("users")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    const row = (id: string, type: string, title: string, extra: Record<string, unknown> = {}) => ({
      user_id: user.id,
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
        row("25500000-0000-4000-8000-000000000001", "shopping", "Farine", { quantity: "500 g" }),
        row("25500000-0000-4000-8000-000000000002", "shopping", "Pain", { checked: true }),
        row("25500000-0000-4000-8000-000000000003", "book", "Dune", { status: "read" }),
      ])
      .execute();
    const snapshot = () =>
      testDb.db
        .selectFrom("items")
        .select(["id", "type", "title", "status", "quantity", "checked"])
        .orderBy("id")
        .execute();
    const columns = async () =>
      (
        await testDb.db
          .selectFrom("information_schema.columns")
          .select("column_name")
          .where("table_schema", "=", testDb.schema)
          .where("table_name", "=", "items")
          .execute()
      ).map((column) => column.column_name as string);
    const QUANTITY_COLUMNS = ["quantity_hundredths", "quantity_unit", "quantity_note"];
    const before = await snapshot();

    await testDb.underSchemaLock(() => shoppingQuantitiesMigration.down(testDb.db));
    for (const column of QUANTITY_COLUMNS) expect(await columns()).not.toContain(column);
    expect(await columns()).toContain("quantity");
    expect(await snapshot()).toEqual(before);

    await testDb.underSchemaLock(() => shoppingQuantitiesMigration.up(testDb.db));
    expect(await columns()).toEqual(expect.arrayContaining(QUANTITY_COLUMNS));
    expect(await snapshot()).toEqual(before);
    const lines = await testDb.db
      .selectFrom("items")
      .select(["quantity_hundredths", "quantity_unit", "quantity_note"])
      .where("type", "=", "shopping")
      .execute();
    expect(lines).toEqual([
      { quantity_hundredths: null, quantity_unit: null, quantity_note: null },
      { quantity_hundredths: null, quantity_unit: null, quantity_note: null },
    ]);
  });
});
