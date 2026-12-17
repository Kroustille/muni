import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as projectIdeasMigration from "../../db/migrations/0031_project_ideas";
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
import { itemToWire, newItem, type Item, type ItemWire } from "@/domain/item";
import type { ServerContainer } from "@/composition/server";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/**
 * 024 (plan § Testing strategy, T2410): the project idea fields travel on the items channel through
 * the real `/api/sync/push` and `/api/sync/pull` routes, the server merge and PostgreSQL. Each
 * gesture that changes the status writes `status` and `realized_on` with one stamp, so two devices
 * converge on the later choice as one unit; an older tab's push keeps the server's fields; the
 * push validation and the database refuse them outside ideas.
 */

const APP_URL = "http://muni.test";
const T0 = Date.parse("2026-12-10T10:00:00.000Z");
const PROJECT = "c0de0000-0000-4000-8000-000000000024";
const OTHER_PROJECT = "c0de0000-0000-4000-8000-000000000025";

let testDb: TestDatabase;
const tokens: Record<string, string> = {};
let nextId = 0;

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
    idGenerator: {
      newId: () => `24100000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
    },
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

function wireOf(type: "idea" | "book", overrides: Record<string, unknown> = {}): ItemWire {
  const wire = itemToWire(
    newItem({
      id: `24200000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
      type,
      title: type === "idea" ? "Export CSV" : "Dune",
      createdAt: new Date(T0).toISOString(),
      ...(type === "idea" ? { notes: "Export CSV" } : {}),
    }),
  );
  return {
    ...wire,
    fields_updated_at: { title: "1765360800000-0-raw" },
    ...overrides,
  } as ItemWire;
}

/** A project idea added on `on`, open, at `rank`. */
function addIdea(on: Device, text: string, rank: string): Promise<Item> {
  return on.items.createItem("idea", text, {
    notes: text,
    status: "open",
    projectId: PROJECT,
    projectRank: rank,
  });
}

/** Every device and the server agree on the row. */
async function expectConverged(id: string, devices: Device[], expected: Partial<Item>) {
  const [first, ...others] = await Promise.all(devices.map((d) => d.items.getItem(id)));
  expect(first).toMatchObject(expected);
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
  tokens.owner = (await sessions.signInWithIdentity({ email: "ideas@projects.test" })).sessionToken;
});

afterAll(async () => {
  resetServerContainer();
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

describe("project ideas through the sync routes and PostgreSQL", () => {
  it("carries the three fields to another device and back", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await addIdea(a, "Export CSV des lectures", "a0");
    await a.engine.run();

    const [stored] = await testDb.db
      .selectFrom("items")
      .select(["project_id", "project_rank", "realized_on", "status"])
      .execute();
    expect(stored).toEqual({
      project_id: PROJECT,
      project_rank: "a0",
      realized_on: null,
      status: "open",
    });

    await b.engine.run();
    expect(await b.items.getItem(idea.id)).toEqual(await a.items.getItem(idea.id));

    b.advance(60_000);
    await b.items.updateItem(
      idea.id,
      { status: "realized", realizedOn: "2026-12-09" },
      { stampTogether: true },
    );
    await b.engine.run();
    await a.engine.run();
    await expectConverged(idea.id, [a, b], {
      projectId: PROJECT,
      status: "realized",
      realizedOn: "2026-12-09",
    });
  });

  it("converges on one order when two devices reorder offline", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const first = await addIdea(a, "Première", "a");
    const second = await addIdea(a, "Deuxième", "b");
    const third = await addIdea(a, "Troisième", "c");
    await a.engine.run();
    await b.engine.run();

    // A puts the third on top; B, later, puts the second on top. Each writes one row.
    a.advance(30_000);
    await a.items.updateItem(third.id, { projectRank: "0" });
    b.advance(60_000);
    await b.items.updateItem(second.id, { projectRank: "0" });
    await a.engine.run();
    await b.engine.run();
    await a.engine.run();

    const order = async (on: Device) =>
      (await Promise.all([first, second, third].map((idea) => on.items.getItem(idea.id))))
        .map((idea) => [idea!.projectRank!, idea!.id, idea!.title] as const)
        .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : 1))
        .map(([, , title]) => title);
    expect(await order(a)).toEqual(await order(b));
    expect(new Set(await order(a)).size).toBe(3);
  });

  it("converges on the later of a realize and a change of day, as one unit", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await addIdea(a, "Mode sombre", "a");
    await a.engine.run();
    await b.engine.run();

    // Offline: A realizes it today; B, later, says it was done two days ago.
    a.advance(30_000);
    await a.items.updateItem(
      idea.id,
      { status: "realized", realizedOn: "2026-12-10", projectRank: null },
      { stampTogether: true },
    );
    b.advance(60_000);
    await b.items.updateItem(
      idea.id,
      { status: "realized", realizedOn: "2026-12-08" },
      { stampTogether: true },
    );
    await a.engine.run();
    await b.engine.run();
    await a.engine.run();
    await expectConverged(idea.id, [a, b], { status: "realized", realizedOn: "2026-12-08" });

    // Then A reopens it, later still: the status and the day go back together.
    a.advance(120_000);
    await a.items.updateItem(
      idea.id,
      { status: "open", realizedOn: null, projectRank: "z" },
      { stampTogether: true },
    );
    await a.engine.run();
    await b.engine.run();
    await expectConverged(idea.id, [a, b], { status: "open", realizedOn: null, projectRank: "z" });
  });

  it("keeps the project when an older tab pushes the idea without the new keys", async () => {
    const a = device("device-a");
    const idea = await addIdea(a, "Recherche plein texte", "a");
    await a.engine.run();
    const [stored] = await (
      await routesFetch("owner")(`${APP_URL}/api/sync/pull?limit=100`)
    )
      .json()
      .then((body: { items: ItemWire[] }) => body.items);

    // The older tab read the row without the keys, then edited the text.
    const { project_id, project_rank, realized_on, ...older } = stored!;
    void project_id;
    void project_rank;
    void realized_on;
    const stamps = { ...older.fields_updated_at };
    delete stamps.project_id;
    delete stamps.project_rank;
    const response = await pushRaw([
      {
        ...older,
        notes: "Recherche plein texte\navec les accents",
        fields_updated_at: { ...stamps, notes: `${T0 + 600_000}-0-older-tab` },
      },
    ]);
    expect(response.status).toBe(200);

    const [row] = await testDb.db
      .selectFrom("items")
      .select(["notes", "project_id", "project_rank"])
      .where("id", "=", idea.id)
      .execute();
    expect(row).toEqual({
      notes: "Recherche plein texte\navec les accents",
      project_id: PROJECT,
      project_rank: "a",
    });
  });

  it("moves an idea to another project and detaches it", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await addIdea(a, "Widget", "a");
    await a.engine.run();
    await b.engine.run();
    b.advance(1_000);
    await b.items.updateItem(idea.id, { projectId: OTHER_PROJECT, projectRank: "m" });
    await b.engine.run();
    await a.engine.run();
    await expectConverged(idea.id, [a, b], { projectId: OTHER_PROJECT, projectRank: "m" });

    a.advance(10_000);
    await a.items.updateItem(idea.id, { projectId: null, projectRank: null });
    await a.engine.run();
    await b.engine.run();
    await expectConverged(idea.id, [a, b], { projectId: null, projectRank: null });
    const pulled = await (await routesFetch("owner")(`${APP_URL}/api/sync/pull?limit=100`)).json();
    expect(pulled.items[0]).not.toHaveProperty("project_id");
  });

  it.each([
    ["a book with a project", () => wireOf("book", { project_id: PROJECT })],
    ["a book with a rank", () => wireOf("book", { project_rank: "a" })],
    ["a book with a realization day", () => wireOf("book", { realized_on: "2026-12-09" })],
    ["an idea with a bad rank", () => wireOf("idea", { project_rank: "a-b" })],
    ["an idea with an empty rank", () => wireOf("idea", { project_rank: "" })],
    ["an idea with a project that is not a uuid", () => wireOf("idea", { project_id: "muni" })],
    ["an idea with a bad day", () => wireOf("idea", { realized_on: "2026-02-30" })],
    ["an idea realized after tomorrow (UTC)", () => wireOf("idea", { realized_on: "2026-12-12" })],
  ])("refuses %s with 422", async (_name, row) => {
    const response = await pushRaw([row()]);
    expect(response.status).toBe(422);
    expect(await testDb.db.selectFrom("items").select("id").execute()).toEqual([]);
  });

  it("accepts an idea realized tomorrow in UTC (a zone ahead of the server)", async () => {
    const response = await pushRaw([
      wireOf("idea", {
        status: "realized",
        project_id: PROJECT,
        project_rank: "a",
        realized_on: "2026-12-11",
      }),
    ]);
    expect(response.status).toBe(200);
  });
});

describe("database checks (items_project_idea_fields)", () => {
  const at = new Date(T0).toISOString();
  const row = async (type: string, extra: Record<string, unknown>) => {
    const user = await testDb.db
      .selectFrom("users")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    return {
      user_id: user.id,
      id: `24300000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
      type,
      title: "Titre",
      created_at: at,
      fields_updated_at: JSON.stringify({}),
      server_updated_at: at,
      ...extra,
    };
  };

  it.each([
    ["a book with a project", "book", { project_id: PROJECT }],
    ["a shopping row with a rank", "shopping", { project_rank: "a" }],
    ["a recipe with a realization day", "recipe", { realized_on: "2026-12-09" }],
    ["an idea with a bad rank", "idea", { notes: "Texte", project_rank: "a b" }],
    ["an idea with a rank too long", "idea", { notes: "Texte", project_rank: "x".repeat(65) }],
  ])("rejects %s", async (_name, type, extra) => {
    await expect(
      testDb.db
        .insertInto("items")
        .values(await row(type, extra))
        .execute(),
    ).rejects.toThrow(/items_project_idea_fields/);
  });

  it("accepts an idea with the three fields", async () => {
    await testDb.db
      .insertInto("items")
      .values(
        await row("idea", {
          notes: "Texte",
          status: "realized",
          project_id: PROJECT,
          project_rank: "Zz09",
          realized_on: "2026-12-09",
        }),
      )
      .execute();
    expect(await testDb.db.selectFrom("items").select("id").execute()).toHaveLength(1);
  });
});

describe("migration 0031_project_ideas", () => {
  it("goes down and up again with pre-024 rows untouched", { timeout: 30_000 }, async () => {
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
        row("24400000-0000-4000-8000-000000000001", "book", "Dune", { status: "read" }),
        row("24400000-0000-4000-8000-000000000002", "idea", "Idée", {
          notes: "Idée",
          status: "realized",
          resurfaced_on: "2026-12-01",
        }),
        row("24400000-0000-4000-8000-000000000003", "shopping", "Pain", { checked: true }),
      ])
      .execute();
    const snapshot = () =>
      testDb.db
        .selectFrom("items")
        .select(["id", "type", "title", "status", "notes", "checked", "resurfaced_on"])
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
    const before = await snapshot();

    await testDb.underSchemaLock(() => projectIdeasMigration.down(testDb.db));
    for (const column of ["project_id", "project_rank", "realized_on"]) {
      expect(await columns()).not.toContain(column);
    }
    expect(await snapshot()).toEqual(before);

    await testDb.underSchemaLock(() => projectIdeasMigration.up(testDb.db));
    expect(await columns()).toEqual(
      expect.arrayContaining(["project_id", "project_rank", "realized_on"]),
    );
    expect(await snapshot()).toEqual(before);
    const ideas = await testDb.db
      .selectFrom("items")
      .select(["project_id", "project_rank", "realized_on"])
      .where("type", "=", "idea")
      .execute();
    expect(ideas).toEqual([{ project_id: null, project_rank: null, realized_on: null }]);
  });
});
