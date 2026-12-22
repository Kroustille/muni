import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as migration from "../../db/migrations/0033_reading_days";
import { createPostgresReadingDaysRepository } from "@/adapters/postgres/reading-days-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import {
  createReadingDaysSyncService,
  type ReadingDaysSyncService,
} from "@/application/server/reading-days-sync-service";
import { SyncValidationError, type RowError } from "@/application/server/sync-service";
import { readingDayId, readingDayToWire, type ReadingDayWire } from "@/domain/reading-day";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import { runningClock } from "../helpers/running-clock";
import { DEVICE_ONE, DEVICE_TWO, buildReadingDay, stampAt } from "../unit/reading-days/fixtures";

/** 026 T2614: `/api/sync/reading-days/*` over PostgreSQL (plan § Sync). */

const NOW = new Date("2026-12-16T20:00:00.000Z");

let testDb: TestDatabase;
let sync: ReadingDaysSyncService;
let clock: Date;
let userCounter = 0;
let bookCounter = 0;

/** A fresh account per test: every test reads its own whole pull. */
async function newUser(database: TestDatabase = testDb): Promise<string> {
  userCounter += 1;
  const id = `26000000-0000-4000-8000-${String(userCounter).padStart(12, "0")}`;
  await createPostgresUserRepository(database.db).create({
    id,
    email: `reading-days-${userCounter}@test.local`,
    googleSub: null,
    createdAt: NOW,
  });
  return id;
}

const newBookId = (): string =>
  `b0000000-0000-4000-8000-${String((bookCounter += 1)).padStart(12, "0")}`;

type Overrides = Parameters<typeof buildReadingDay>[0];
const wire = async (overrides: Overrides = {}): Promise<ReadingDayWire> =>
  readingDayToWire(await buildReadingDay(overrides));

/** `row` removed under a stamp of its own. */
const removedAt = (row: ReadingDayWire, iso: string, device = DEVICE_ONE): ReadingDayWire => ({
  ...row,
  deleted_at: iso,
  fields_updated_at: { deleted_at: stampAt(iso, device) },
});

const recordedAt = (row: ReadingDayWire, iso: string, device = DEVICE_ONE): ReadingDayWire => ({
  ...row,
  deleted_at: null,
  created_at: iso,
  fields_updated_at: { deleted_at: stampAt(iso, device) },
});

async function rejection(run: Promise<unknown>): Promise<RowError[]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof SyncValidationError) return error.rowErrors;
    throw error;
  }
  throw new Error("expected a SyncValidationError");
}

const pullAll = async (userId: string) => (await sync.pull(userId, null, 500)).days;

beforeAll(async () => {
  testDb = await createTestDatabase();
  clock = NOW;
  sync = createReadingDaysSyncService({
    repository: createPostgresReadingDaysRepository(testDb.db),
    now: () => clock,
  });
});

afterAll(async () => {
  await testDb?.destroy();
});

describe("reading days sync (026)", () => {
  it("round-trips a day, then pulls nothing new from the cursor", async () => {
    const user = await newUser();
    const day = await wire({
      page: 212,
      fieldsUpdatedAt: {
        page: stampAt("2026-12-16T19:00:00.000Z"),
        deletedAt: stampAt("2026-12-16T19:00:00.000Z"),
      },
    });
    const service = createReadingDaysSyncService({
      repository: createPostgresReadingDaysRepository(testDb.db),
      now: runningClock(NOW),
    });
    const pushed = await service.push(user, { days: [day] });
    expect(pushed.days).toEqual([{ ...day, server_updated_at: expect.any(String) }]);

    const pulled = await service.pull(user, null, 500);
    expect(pulled).toMatchObject({ days: pushed.days, hasMore: false });

    const again = await service.pull(user, pulled.cursor, 500);
    expect(again).toMatchObject({ days: [], cursor: pulled.cursor, hasMore: false });
  });

  it("keeps one row for one book and day told by two devices, two rows for two days", async () => {
    const user = await newUser();
    const bookId = newBookId();
    const fromOne = await wire({ bookId, readOn: "2026-12-15" });
    const withPage = await wire({
      bookId,
      readOn: "2026-12-15",
      page: 88,
      createdAt: "2026-12-15T18:00:00.000Z",
      fieldsUpdatedAt: {
        page: stampAt("2026-12-15T18:00:00.000Z", DEVICE_TWO),
        deletedAt: stampAt("2026-12-15T18:00:00.000Z", DEVICE_TWO),
      },
    });
    const otherDay = await wire({ bookId, readOn: "2026-12-16" });
    expect(fromOne.id).toBe(withPage.id);

    await sync.push(user, { days: [fromOne] });
    await sync.push(user, { days: [withPage, otherDay] });

    const days = await pullAll(user);
    expect(days.map((row) => row.read_on).sort()).toEqual(["2026-12-15", "2026-12-16"]);
    expect(days.find((row) => row.id === fromOne.id)).toMatchObject({
      page: 88,
      created_at: "2026-12-15T18:00:00.000Z",
      deleted_at: null,
    });
  });

  it("merges the same day sent twice in one batch", async () => {
    const user = await newUser();
    const day = await wire();
    const removed = removedAt(day, "2026-12-16T21:00:00.000Z");
    await sync.push(user, { days: [removed, day] });
    expect(await pullAll(user)).toMatchObject([{ id: day.id, deleted_at: removed.deleted_at }]);
  });

  it.each([
    ["the removal came first", true],
    ["the record came first", false],
  ])("lets the later stamp win between a removal and a record: %s", async (_name, removalFirst) => {
    const user = await newUser();
    const early = "2026-12-16T18:00:00.000Z";
    const late = "2026-12-16T19:00:00.000Z";
    const inOrder = (rows: ReadingDayWire[]) => (removalFirst ? rows : [...rows].reverse());

    const day = await wire({ bookId: newBookId() });
    for (const row of inOrder([removedAt(day, late), recordedAt(day, early, DEVICE_TWO)])) {
      await sync.push(user, { days: [row] });
    }
    const other = await wire({ bookId: newBookId() });
    for (const row of inOrder([removedAt(other, early), recordedAt(other, late, DEVICE_TWO)])) {
      await sync.push(user, { days: [row] });
    }

    const stored = new Map((await pullAll(user)).map((row) => [row.id, row]));
    expect(stored.get(day.id)?.deleted_at).toBe(late);
    expect(stored.get(other.id)?.deleted_at).toBeNull();
  });

  it("keeps the server stamp of a row that brings nothing new", async () => {
    const user = await newUser();
    const day = await wire({
      page: 12,
      fieldsUpdatedAt: {
        // The other order than PostgreSQL gives back.
        deletedAt: stampAt("2026-12-16T19:00:00.000Z"),
        page: stampAt("2026-12-16T19:00:00.000Z"),
      },
    });
    const first = await sync.push(user, { days: [day] });
    clock = new Date(NOW.getTime() + 60_000);
    try {
      expect(await sync.push(user, { days: [day] })).toEqual(first);
      // An older evidence of the same day (another device keeping the past) says nothing new.
      const older = {
        ...recordedAt(day, "2026-12-16T18:00:00.000Z", DEVICE_TWO),
        created_at: day.created_at,
        page: null,
      };
      expect(await sync.push(user, { days: [older] })).toEqual(first);
    } finally {
      clock = NOW;
    }
  });

  it("names every row it refuses, and stores nothing of the batch", async () => {
    const user = await newUser();
    const good = await wire({ bookId: newBookId() });
    const push = (row: unknown) => sync.push(user, { days: [good, row as ReadingDayWire] });

    const wrongId = { ...(await wire()), id: await readingDayId(newBookId(), "2026-12-16") };
    expect(await rejection(push(wrongId))).toEqual([
      { index: 1, id: wrongId.id, message: "id does not match book and day" },
    ]);

    const tooLate = await wire({ readOn: "2026-12-18" });
    expect(await rejection(push(tooLate))).toEqual([
      { index: 1, id: tooLate.id, message: "read_on is in the future" },
    ]);

    const day = await wire();
    expect(await rejection(push({ ...day, user_id: await newUser() }))).toEqual([
      { index: 1, id: day.id, message: "user_id must not be present" },
    ]);
    for (const bad of [
      { ...day, extra: 1 },
      { ...day, page: -1 },
      { ...day, page: 3_000_000_000 },
      { ...day, read_on: "2026-02-30" },
      { ...day, fields_updated_at: { deleted_at: "not a stamp" } },
    ]) {
      expect(await rejection(push(bad))).toEqual([
        { index: 1, id: day.id, message: expect.any(String) },
      ]);
    }

    expect(await pullAll(user)).toEqual([]);
  });

  it("accepts tomorrow in UTC, and a day whose book the server does not have", async () => {
    const user = await newUser();
    const day = await wire({ bookId: newBookId(), readOn: "2026-12-17" });
    await sync.push(user, { days: [day] });
    expect(await pullAll(user)).toMatchObject([{ id: day.id, read_on: "2026-12-17" }]);
  });

  it("never lets a stored row change its book or its day", async () => {
    const user = await newUser();
    const day = await wire({ bookId: newBookId() });
    // Reachable only by writing around the service: the id is derived from both.
    await testDb.db
      .insertInto("reading_day")
      .values({
        user_id: user,
        ...day,
        read_on: "2026-12-01",
        fields_updated_at: JSON.stringify(day.fields_updated_at),
        server_updated_at: NOW,
      })
      .execute();
    expect(await rejection(sync.push(user, { days: [day] }))).toEqual([
      { index: 0, id: day.id, message: "reading day identity is immutable" },
    ]);
  });

  it("pages over 500 rows without skipping one", async () => {
    const user = await newUser();
    const rows = await Promise.all(
      Array.from({ length: 620 }, () => wire({ bookId: newBookId(), readOn: "2026-12-10" })),
    );
    // One server time for both batches: the stamps must still differ.
    await sync.push(user, { days: rows.slice(0, 310) });
    await sync.push(user, { days: rows.slice(310) });
    clock = new Date(NOW.getTime() + 60_000);

    const first = await sync.pull(user, null, 500);
    expect(first.days).toHaveLength(500);
    expect(first.hasMore).toBe(true);
    const second = await sync.pull(user, first.cursor, 500);
    expect(second.days).toHaveLength(120);
    expect(second.hasMore).toBe(false);
    expect(new Set([...first.days, ...second.days].map((row) => row.id)).size).toBe(620);
    clock = NOW;
  });

  it("keeps accounts apart, days and start date", async () => {
    const [one, two] = [await newUser(), await newUser()];
    const day = await wire({ bookId: newBookId() });
    await sync.push(one, { days: [day], started_at: "2026-12-15T08:00:00.000Z" });
    expect(await sync.pull(two, null, 500)).toEqual({
      days: [],
      cursor: "",
      hasMore: false,
      started_at: null,
    });

    // The same book and day id in the other account is another row.
    await sync.push(two, { days: [removedAt(day, "2026-12-16T21:00:00.000Z")] });
    expect((await pullAll(one))[0]?.deleted_at).toBeNull();
    expect((await pullAll(two))[0]?.deleted_at).toBe("2026-12-16T21:00:00.000Z");
  });

  it("needs a user", async () => {
    await expect(sync.push("", { days: [] })).rejects.toThrow("unauthenticated");
    await expect(sync.pull("", null, 500)).rejects.toThrow("unauthenticated");
  });
});

describe("the account's first use, `started_at` (026 D7)", () => {
  it("keeps the earliest one sent and returns it with every push and pull", async () => {
    const user = await newUser();
    expect(await sync.push(user, { days: [] })).toEqual({ days: [], started_at: null });

    const start = async (started_at?: string) =>
      (await sync.push(user, { days: [], started_at })).started_at;
    expect(await start("2026-12-15T08:00:00.000Z")).toBe("2026-12-15T08:00:00.000Z");
    expect(await start("2026-12-16T08:00:00.000Z")).toBe("2026-12-15T08:00:00.000Z");
    expect(await start("2026-12-14T09:00:00.000+01:00")).toBe("2026-12-14T08:00:00.000Z");
    expect(await start()).toBe("2026-12-14T08:00:00.000Z");
    expect((await sync.pull(user, null, 500)).started_at).toBe("2026-12-14T08:00:00.000Z");
  });

  it("is never in the future: a clock that runs ahead gives the server's time", async () => {
    const user = await newUser();
    const pushed = await sync.push(user, { days: [], started_at: "2027-01-01T00:00:00.000Z" });
    expect(pushed.started_at).toBe(NOW.toISOString());
  });

  it("is not kept from a refused batch", async () => {
    const user = await newUser();
    const tooLate = await wire({ readOn: "2026-12-18" });
    await rejection(sync.push(user, { days: [tooLate], started_at: "2026-12-15T08:00:00.000Z" }));
    expect((await sync.pull(user, null, 500)).started_at).toBeNull();
  });
});

describe("migration 0033_reading_days", () => {
  it("goes up, down and up again, then takes rows", { timeout: 30_000 }, async () => {
    const db = await createTestDatabase();
    try {
      const tables = async () =>
        (
          await sql<{ table_name: string }>`
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = ${db.schema} AND table_name LIKE 'reading_day%'`.execute(db.db)
        ).rows
          .map((row) => row.table_name)
          .sort();
      expect(await tables()).toEqual(["reading_day", "reading_day_start"]);
      await db.underSchemaLock(() => migration.down(db.db));
      expect(await tables()).toEqual([]);
      await db.underSchemaLock(() => migration.up(db.db));
      expect(await tables()).toEqual(["reading_day", "reading_day_start"]);

      const user = await newUser(db);
      const service = createReadingDaysSyncService({
        repository: createPostgresReadingDaysRepository(db.db),
        now: () => NOW,
      });
      await service.push(user, { days: [await wire()], started_at: NOW.toISOString() });
      expect((await service.pull(user, null, 500)).days).toHaveLength(1);

      // Deleting the account takes both tables' rows with it.
      await db.db.deleteFrom("users").where("id", "=", user).execute();
      for (const table of ["reading_day", "reading_day_start"]) {
        expect(await db.db.selectFrom(table).selectAll().execute()).toEqual([]);
      }
    } finally {
      await db.destroy();
    }
  });
});
