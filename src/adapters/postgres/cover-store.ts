import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import {
  COVER_CACHE_EVICTION_TARGET_RATIO,
  type CoverCacheEntry,
  type CoverStore,
} from "../../application/ports/cover-store";
import type { CoverImageType } from "../../domain/cover-image";
import type { CoverCache, DB } from "./db-types";

function toEntry(row: Selectable<CoverCache>): CoverCacheEntry | null {
  const fetchedAt = new Date(row.fetched_at);
  const lastAccessAt = new Date(row.last_access_at);
  if (row.status === "none") {
    return { cacheKey: row.cache_key, status: "none", fetchedAt, lastAccessAt };
  }
  if (row.status !== "ok" || row.bytes === null || row.content_type === null || !row.etag) {
    return null;
  }
  return {
    cacheKey: row.cache_key,
    status: "ok",
    contentType: row.content_type as CoverImageType,
    bytes: new Uint8Array(row.bytes.buffer, row.bytes.byteOffset, row.bytes.byteLength),
    etag: row.etag,
    fetchedAt,
    lastAccessAt,
  };
}

function toRow(entry: CoverCacheEntry) {
  const payload =
    entry.status === "ok"
      ? {
          content_type: entry.contentType,
          bytes: Buffer.from(entry.bytes),
          byte_size: entry.bytes.byteLength,
          etag: entry.etag,
        }
      : { content_type: null, bytes: null, byte_size: 0, etag: null };
  return {
    status: entry.status,
    ...payload,
    fetched_at: entry.fetchedAt,
    last_access_at: entry.lastAccessAt,
  };
}

/** `cover_cache` (migration 0022): one row per canonical cover key, shared by all users. */
export function createPostgresCoverStore(db: Kysely<DB>): CoverStore {
  return {
    async get(cacheKey) {
      const row = await db
        .selectFrom("cover_cache")
        .selectAll()
        .where("cache_key", "=", cacheKey)
        .executeTakeFirst();
      return row ? toEntry(row) : null;
    },

    async put(entry) {
      const row = toRow(entry);
      await db
        .insertInto("cover_cache")
        .values({ cache_key: entry.cacheKey, ...row })
        .onConflict((oc) => oc.column("cache_key").doUpdateSet(row))
        .execute();
    },

    async touch(cacheKey, at) {
      await db
        .updateTable("cover_cache")
        .set({ last_access_at: at })
        .where("cache_key", "=", cacheKey)
        .execute();
    },

    async evictToFit(maxBytes) {
      const { total } = await db
        .selectFrom("cover_cache")
        .select(sql<string>`coalesce(sum(byte_size), 0)`.as("total"))
        .executeTakeFirstOrThrow();
      if (Number(total) <= maxBytes) return;
      const target = Math.floor(maxBytes * COVER_CACHE_EVICTION_TARGET_RATIO);
      // Keep the most recently accessed rows while their running total fits the target.
      await sql`
        DELETE FROM cover_cache
        WHERE cache_key IN (
          SELECT cache_key FROM (
            SELECT
              cache_key,
              sum(byte_size) OVER (
                ORDER BY last_access_at DESC, cache_key DESC
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
              ) AS kept_bytes
            FROM cover_cache
          ) AS ranked
          WHERE kept_bytes > ${target}
        )
      `.execute(db);
    },
  };
}
