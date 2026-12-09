import { type Kysely, sql } from "kysely";

/**
 * 016 covers: server cache of book covers and film posters (contracts/covers-api.md).
 * Public catalog images keyed by public identifiers: no user_id, no link to any user row.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable("cover_cache")
    .addColumn("cache_key", "text", (col) => col.notNull().primaryKey())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("content_type", "text")
    .addColumn("bytes", "bytea")
    .addColumn("byte_size", "integer", (col) => col.notNull())
    .addColumn("etag", "text")
    .addColumn("fetched_at", "timestamptz", (col) => col.notNull())
    .addColumn("last_access_at", "timestamptz", (col) => col.notNull())
    .addCheckConstraint("cover_cache_status", sql`status IN ('ok', 'none')`)
    .addCheckConstraint(
      "cover_cache_content_type",
      sql`content_type IS NULL OR content_type IN ('image/jpeg', 'image/png', 'image/webp')`,
    )
    .addCheckConstraint(
      "cover_cache_ok_payload",
      sql`status <> 'ok' OR (content_type IS NOT NULL AND bytes IS NOT NULL AND etag IS NOT NULL)`,
    )
    .addCheckConstraint(
      "cover_cache_none_payload",
      sql`status <> 'none' OR (content_type IS NULL AND bytes IS NULL AND etag IS NULL)`,
    )
    .addCheckConstraint("cover_cache_bytes_max", sql`octet_length(bytes) <= 2097152`)
    .addCheckConstraint("cover_cache_byte_size", sql`byte_size = coalesce(octet_length(bytes), 0)`)
    .execute();

  await db.schema
    .createIndex("cover_cache_last_access_at_idx")
    .on("cover_cache")
    .column("last_access_at")
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("cover_cache").execute();
}
