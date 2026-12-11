import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as ideaMigration from "../../db/migrations/0028_idea_items";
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
import { createIdeaUseCases, type IdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases, type ItemUseCases } from "@/application/items";
import { createSyncService } from "@/application/server/sync-service";
import { createSyncEngine, type SyncEngine } from "@/application/sync/engine";
import { ideaTitleFromText } from "@/domain/ideas/idea-text";
import { itemToWire, newItem, type ItemWire } from "@/domain/item";
import type { ServerContainer } from "@/composition/server";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/**
 * 021 (contracts/ideas-sync-api.md « Tests », SC-003, SC-005, SC-015): ideas travel on the items
 * channel through the real `/api/sync/push` and `/api/sync/pull` routes, the server merge and
 * PostgreSQL; bad rows are refused by the push validation and by the database checks.
 */

const APP_URL = "http://muni.test";
const T0 = Date.parse("2026-12-10T10:00:00.000Z");

let testDb: TestDatabase;
const tokens: Record<string, string> = {};
let nextId = 0;

/** A fetch that hands each request to its route handler, signed in as `account`. */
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

type Device = {
  items: ItemUseCases;
  ideas: IdeaUseCases;
  engine: SyncEngine;
  advance(ms: number): void;
};

function device(name: string, account = "owner"): Device {
  const repository = new InMemoryItemRepository();
  let clock = T0;
  const items = createItemUseCases({
    repository,
    idGenerator: {
      newId: () => `32000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
    },
    now: () => clock,
  });
  void repository.meta.set("deviceId", name);
  const engine = createSyncEngine({
    repository,
    remote: createHttpRemoteStore({ fetch: routesFetch(account), baseUrl: APP_URL }),
    items,
    pullLimit: 100,
    now: () => clock,
    sleep: async () => undefined,
  });
  return { items, ideas: createIdeaUseCases({ items }), engine, advance: (ms) => (clock += ms) };
}

/** Pushes raw rows through the route, as a client would. */
async function pushRaw(rows: unknown[], account = "owner"): Promise<Response> {
  return routesFetch(account)(`${APP_URL}/api/sync/push`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: rows }),
  });
}

function ideaWire(overrides: Partial<Record<keyof ItemWire, unknown>> = {}): ItemWire {
  const wire = itemToWire(
    newItem({
      id: `33000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
      type: "idea",
      title: "Une idée",
      createdAt: new Date(T0).toISOString(),
      notes: "Une idée\nsur deux lignes",
    }),
  );
  return {
    ...wire,
    fields_updated_at: { title: "1765360800000-0-raw", notes: "1765360800000-0-raw" },
    ...overrides,
  } as ItemWire;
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
  tokens.owner = (await sessions.signInWithIdentity({ email: "ideas@items.test" })).sessionToken;
  tokens.other = (await sessions.signInWithIdentity({ email: "other@items.test" })).sessionToken;
});

afterAll(async () => {
  resetServerContainer();
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("items").execute();
});

describe("ideas through the sync routes and PostgreSQL", () => {
  it("carries a three-line idea to another device byte for byte", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await a.ideas.createIdea({
      text: "  Repeindre le banc du jardin\n\nen bleu, demander au voisin\r\n",
    });
    await a.engine.run();

    const [stored] = await testDb.db
      .selectFrom("items")
      .select(["type", "title", "notes", "status", "resurfaced_on", "snoozed_until"])
      .execute();
    expect(stored).toEqual({
      type: "idea",
      title: "Repeindre le banc du jardin",
      notes: "Repeindre le banc du jardin\n\nen bleu, demander au voisin",
      status: "open",
      resurfaced_on: null,
      snoozed_until: null,
    });

    await b.engine.run();
    expect(await b.items.getItem(idea.id)).toEqual(await a.items.getItem(idea.id));
  });

  it("keeps a text edit from A and a state change from B", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await a.ideas.createIdea({ text: "Essayer la randonnée du lac" });
    await a.engine.run();
    await b.engine.run();

    a.advance(60_000);
    await a.ideas.updateIdeaText(idea.id, "Essayer la randonnée du lac\nen partant tôt");
    b.advance(90_000);
    await b.ideas.setIdeaStatus(idea.id, "realized");
    await a.engine.run();
    await b.engine.run();
    await a.engine.run();

    for (const items of [a.items, b.items]) {
      expect(await items.getItem(idea.id)).toMatchObject({
        notes: "Essayer la randonnée du lac\nen partant tôt",
        status: "realized",
      });
    }
  });

  it("gives both the title and the text of the later edit when both devices edit (SC-005)", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await a.ideas.createIdea({ text: "Base\nsuite" });
    await a.engine.run();
    await b.engine.run();

    // A changes the first line; B, later, only the second line (its title is unchanged).
    a.advance(60_000);
    await a.ideas.updateIdeaText(idea.id, "Titre de A\nsuite");
    b.advance(120_000);
    await b.ideas.updateIdeaText(idea.id, "Base\nsuite de B");
    await a.engine.run();
    await b.engine.run();
    await a.engine.run();

    for (const items of [a.items, b.items]) {
      const merged = await items.getItem(idea.id);
      expect(merged?.notes).toBe("Base\nsuite de B");
      expect(merged?.title).toBe(ideaTitleFromText(merged!.notes!));
    }
    const [row] = await testDb.db.selectFrom("items").select(["title", "notes"]).execute();
    expect(row).toEqual({ title: "Base", notes: "Base\nsuite de B" });
  });

  it("merges a claim and a snooze from B with a text edit from A", async () => {
    const a = device("device-a");
    const b = device("device-b");
    const idea = await a.ideas.createIdea({ text: "Apprendre le ukulélé" });
    await a.engine.run();
    await b.engine.run();

    a.advance(60_000);
    await a.ideas.updateIdeaText(idea.id, "Apprendre le ukulélé\navec des vidéos");
    b.advance(30_000);
    await b.ideas.claimResurfacedIdea(idea.id, "2026-12-10");
    await b.ideas.snoozeIdea(idea.id, "2026-12-10");
    await b.engine.run();
    await a.engine.run();
    await b.engine.run();

    for (const items of [a.items, b.items]) {
      expect(await items.getItem(idea.id)).toMatchObject({
        title: "Apprendre le ukulélé",
        notes: "Apprendre le ukulélé\navec des vidéos",
        resurfacedOn: "2026-12-10",
        snoozedUntil: "2027-01-09",
        status: "open",
      });
    }
  });

  it.each([
    ["a book with resurfaced_on", () => bookWire({ resurfaced_on: "2026-12-10" })],
    [
      "a recipe with snoozed_until",
      () => ({ ...bookWire(), type: "recipe", status: null, snoozed_until: "2026-12-10" }),
    ],
    ["an idea with a blank text", () => ideaWire({ notes: "  \n " })],
    ["an idea without text", () => ideaWire({ notes: null })],
    ["an idea with an author", () => ideaWire({ author: "Quelqu'un" })],
    ["an idea with a rating", () => ideaWire({ rating: 4 })],
    ["an idea with an unknown status", () => ideaWire({ status: "read" })],
    ["an idea with checked: true", () => ideaWire({ checked: true })],
    ["an idea with an invalid date", () => ideaWire({ snoozed_until: "2026-02-30" })],
  ])("refuses %s with 422", async (_name, row) => {
    const response = await pushRaw([row()]);
    expect(response.status).toBe(422);
    expect(await testDb.db.selectFrom("items").select("id").execute()).toEqual([]);
  });

  it("accepts an idea with every allowed field", async () => {
    const response = await pushRaw([
      ideaWire({ status: "archived", resurfaced_on: "2026-12-10", snoozed_until: "2027-01-09" }),
    ]);
    expect(response.status).toBe(200);
  });

  it("keeps ideas private to their account (FR-058)", async () => {
    const owner = device("owner-phone");
    const intruder = device("other-phone", "other");
    const idea = await owner.ideas.createIdea({ text: "Mon idée secrète" });
    await owner.engine.run();

    await intruder.engine.run();
    expect(await intruder.items.getItem(idea.id)).toBeUndefined();

    // Pushing a row with the same id creates the other account's own row, never the owner's.
    const response = await pushRaw(
      [
        ideaWire({
          id: idea.id,
          title: "Écrasée",
          notes: "Écrasée",
          fields_updated_at: { title: "9999999999999-0-x", notes: "9999999999999-0-x" },
        }),
      ],
      "other",
    );
    expect(response.status).toBe(200);
    owner.advance(60_000);
    await owner.engine.run();
    expect((await owner.items.getItem(idea.id))?.notes).toBe("Mon idée secrète");
  });
});

function bookWire(overrides: Partial<Record<keyof ItemWire, unknown>> = {}): ItemWire {
  return {
    ...itemToWire(
      newItem({
        id: `34000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
        type: "book",
        title: "Dune",
        createdAt: new Date(T0).toISOString(),
      }),
    ),
    fields_updated_at: { title: "1765360800000-0-raw" },
    ...overrides,
  } as ItemWire;
}

describe("database checks (FR-057)", () => {
  const at = new Date(T0).toISOString();
  async function userId(): Promise<string> {
    const user = await testDb.db
      .selectFrom("users")
      .select("id")
      .limit(1)
      .executeTakeFirstOrThrow();
    return user.id as string;
  }
  const row = async (type: string, extra: Record<string, unknown>) => ({
    user_id: await userId(),
    id: `35000000-0000-4000-8000-${String((nextId += 1)).padStart(12, "0")}`,
    type,
    title: "Titre",
    created_at: at,
    fields_updated_at: JSON.stringify({}),
    server_updated_at: at,
    ...extra,
  });

  it.each([
    ["a book with resurfaced_on", "book", { resurfaced_on: "2026-12-10" }, /items_idea_fields/],
    [
      "a shopping row with snoozed_until",
      "shopping",
      { snoozed_until: "2026-12-10" },
      /items_idea_fields/,
    ],
    ["an idea with a blank text", "idea", { notes: " \n " }, /items_type_fields/],
    ["an idea without text", "idea", {}, /items_type_fields/],
    ["an idea with an author", "idea", { notes: "Texte", author: "X" }, /items_type_fields/],
    [
      "an idea with a status of book",
      "idea",
      { notes: "Texte", status: "read" },
      /items_type_fields/,
    ],
    ["an idea with checked", "idea", { notes: "Texte", checked: true }, /items_type_fields/],
    [
      "an idea with cooked dates",
      "idea",
      { notes: "Texte", cooked_dates: JSON.stringify(["2026-12-01"]) },
      /items_type_fields/,
    ],
    [
      "an idea with a date before 1900",
      "idea",
      { notes: "Texte", snoozed_until: "1899-12-31" },
      /items_idea_fields/,
    ],
  ])("rejects %s", async (_name, type, extra, constraint) => {
    await expect(
      testDb.db
        .insertInto("items")
        .values(await row(type, extra))
        .execute(),
    ).rejects.toThrow(constraint);
  });

  it("accepts an idea in each state with its dates", async () => {
    for (const status of [null, "open", "realized", "archived"]) {
      await testDb.db
        .insertInto("items")
        .values(
          await row("idea", {
            notes: "Une idée\nsuite",
            status,
            resurfaced_on: "2026-12-10",
            snoozed_until: "2027-01-09",
          }),
        )
        .execute();
    }
    expect(await testDb.db.selectFrom("items").select("id").execute()).toHaveLength(4);
  });
});

describe("migration 0028_idea_items (SC-015)", () => {
  // Down and up each wait for the shared schema lock (see item-finish-date-sync.test.ts).
  it("goes down and up again with pre-021 rows untouched", { timeout: 30_000 }, async () => {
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
        row("36000000-0000-4000-8000-000000000001", "book", "Dune", {
          status: "read",
          finished_on: "2019-03-12",
        }),
        row("36000000-0000-4000-8000-000000000002", "movie", "Alien", { status: "watched" }),
        row("36000000-0000-4000-8000-000000000003", "shopping", "Pain", { checked: true }),
        row("36000000-0000-4000-8000-000000000004", "recipe", "Ratatouille", { notes: "Lente" }),
        row("36000000-0000-4000-8000-000000000005", "music_track", "Song", { artist: "Band" }),
      ])
      .execute();
    const snapshot = () =>
      testDb.db
        .selectFrom("items")
        .select(["id", "type", "title", "status", "notes", "checked", "finished_on"])
        .orderBy("id")
        .execute();
    const before = await snapshot();

    // `down` refuses while ideas exist (the restored check would reject them).
    const idea = row("36000000-0000-4000-8000-000000000006", "idea", "Idée", { notes: "Idée" });
    await testDb.db.insertInto("items").values(idea).execute();
    await expect(testDb.underSchemaLock(() => ideaMigration.down(testDb.db))).rejects.toThrow(
      /idea/,
    );
    await testDb.db.deleteFrom("items").where("type", "=", "idea").execute();

    await testDb.underSchemaLock(() => ideaMigration.down(testDb.db));
    const columns = async () =>
      (
        await testDb.db
          .selectFrom("information_schema.columns")
          .select("column_name")
          .where("table_schema", "=", testDb.schema)
          .where("table_name", "=", "items")
          .execute()
      ).map((column) => column.column_name as string);
    expect(await columns()).not.toContain("resurfaced_on");
    expect(await columns()).not.toContain("snoozed_until");
    expect(await snapshot()).toEqual(before);
    // The previous check is back: an idea row is refused.
    await expect(testDb.db.insertInto("items").values(idea).execute()).rejects.toThrow(
      /items_type_fields/,
    );

    await testDb.underSchemaLock(() => ideaMigration.up(testDb.db));
    expect(await columns()).toEqual(expect.arrayContaining(["resurfaced_on", "snoozed_until"]));
    expect(await snapshot()).toEqual(before);
    await testDb.db.insertInto("items").values(idea).execute();
  });
});
