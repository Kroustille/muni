import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPostgresCatalogCacheRepository } from "@/adapters/postgres/catalog-cache-repository";
import { createPostgresCoverStore } from "@/adapters/postgres/cover-store";
import type { CoverCacheEntry } from "@/application/ports/cover-store";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

const T0 = new Date("2026-12-09T12:00:00.000Z");
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
});

afterAll(async () => {
  await testDb?.destroy();
});

beforeEach(async () => {
  await testDb.db.deleteFrom("cover_cache").execute();
});

function ok(cacheKey: string, bytes: Uint8Array, lastAccessAt: Date): CoverCacheEntry {
  return {
    cacheKey,
    status: "ok",
    contentType: "image/jpeg",
    bytes,
    etag: `etag-${cacheKey}`,
    fetchedAt: T0,
    lastAccessAt,
  };
}

function jpegOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set(JPEG.slice(0, Math.min(size, JPEG.length)));
  return bytes;
}

describe("Postgres cover store", () => {
  it("round-trips ok and none rows", async () => {
    const store = createPostgresCoverStore(testDb.db);
    await store.put(ok("book|olcover=1|s", JPEG, T0));
    await store.put({
      cacheKey: "movie|qid=Q1|s",
      status: "none",
      fetchedAt: T0,
      lastAccessAt: T0,
    });

    await expect(store.get("book|olcover=1|s")).resolves.toEqual(ok("book|olcover=1|s", JPEG, T0));
    await expect(store.get("movie|qid=Q1|s")).resolves.toEqual({
      cacheKey: "movie|qid=Q1|s",
      status: "none",
      fetchedAt: T0,
      lastAccessAt: T0,
    });
    await expect(store.get("book|olcover=2|s")).resolves.toBeNull();
  });

  it("replaces a row on put and records accesses on touch", async () => {
    const store = createPostgresCoverStore(testDb.db);
    await store.put(ok("book|olcover=1|s", JPEG, T0));
    const later = new Date(T0.getTime() + 60_000);
    await store.put({
      cacheKey: "book|olcover=1|s",
      status: "none",
      fetchedAt: later,
      lastAccessAt: later,
    });
    await expect(store.get("book|olcover=1|s")).resolves.toMatchObject({ status: "none" });
    const row = await testDb.db
      .selectFrom("cover_cache")
      .select(["byte_size", "bytes", "etag"])
      .where("cache_key", "=", "book|olcover=1|s")
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ byte_size: 0, bytes: null, etag: null });

    const touched = new Date(T0.getTime() + 3_600_000);
    await store.touch("book|olcover=1|s", touched);
    await expect(store.get("book|olcover=1|s")).resolves.toMatchObject({ lastAccessAt: touched });
  });

  it("does nothing while the rows fit the cap", async () => {
    const store = createPostgresCoverStore(testDb.db);
    await store.put(ok("a", jpegOf(100), T0));
    await store.put(ok("b", jpegOf(100), T0));
    await store.evictToFit(200);
    const count = await testDb.db
      .selectFrom("cover_cache")
      .select(sql<string>`count(*)`.as("n"))
      .executeTakeFirstOrThrow();
    expect(Number(count.n)).toBe(2);
  });

  it("evicts the least recently accessed rows down to 90 % of the cap", async () => {
    const store = createPostgresCoverStore(testDb.db);
    for (const [index, key] of ["oldest", "old", "recent", "newest"].entries()) {
      await store.put(ok(key, jpegOf(100), new Date(T0.getTime() + index * 1000)));
    }
    await store.put({
      cacheKey: "stale-none",
      status: "none",
      fetchedAt: T0,
      lastAccessAt: new Date(T0.getTime() - 1000),
    });
    await store.evictToFit(300); // 400 bytes > 300: keep at most 270 bytes
    const keys = await testDb.db
      .selectFrom("cover_cache")
      .select("cache_key")
      .orderBy("cache_key")
      .execute();
    expect(keys.map((row) => row.cache_key)).toEqual(["newest", "recent"]);
  });

  it("enforces the 2 MB cap and the status rules in the schema", async () => {
    const store = createPostgresCoverStore(testDb.db);
    await expect(store.put(ok("big", jpegOf(2 * 1024 * 1024 + 1), T0))).rejects.toThrow();
    await expect(
      sql`INSERT INTO cover_cache (cache_key, status, byte_size, fetched_at, last_access_at)
          VALUES ('bad', 'maybe', 0, now(), now())`.execute(testDb.db),
    ).rejects.toThrow();
    await expect(
      sql`INSERT INTO cover_cache (cache_key, status, byte_size, fetched_at, last_access_at)
          VALUES ('ok-without-bytes', 'ok', 0, now(), now())`.execute(testDb.db),
    ).rejects.toThrow();
  });

  it("has no user column: covers are public catalog data", async () => {
    const columns = await sql<{ column_name: string }>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = ${testDb.schema} AND table_name = 'cover_cache'
      ORDER BY column_name`.execute(testDb.db);
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "byte_size",
      "bytes",
      "cache_key",
      "content_type",
      "etag",
      "fetched_at",
      "last_access_at",
      "status",
    ]);
  });
});

describe("Postgres catalog cache — cover lookup providers", () => {
  it("keeps openlibrary-cover entries 30 days", async () => {
    const cache = createPostgresCatalogCacheRepository(testDb.db);
    await cache.upsert({
      provider: "openlibrary-cover",
      cacheKey: "isbn:9782070612758",
      payload: { coverIds: [2137711], expiresAt: "2027-01-08T12:00:00.000Z" },
      fetchedAt: T0,
    });
    const tenDaysLater = new Date(T0.getTime() + 10 * 24 * 60 * 60 * 1000);
    await expect(
      cache.get("openlibrary-cover", "isbn:9782070612758", tenDaysLater),
    ).resolves.toEqual({
      coverIds: [2137711],
      expiresAt: "2027-01-08T12:00:00.000Z",
    });
  });
});
