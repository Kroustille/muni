import { type Kysely, sql } from "kysely";

/**
 * 026 Jours de lecture: `reading_day` (one row per book and day) and `reading_day_start` (the
 * account's first use of 026). Additive, so the previous release keeps serving while it applies.
 * `book_id` has no foreign key: a day may arrive before its book (plan D2).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable("reading_day")
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("id", "uuid", (col) => col.notNull())
    .addColumn("book_id", "uuid", (col) => col.notNull())
    .addColumn("read_on", "date", (col) => col.notNull())
    .addColumn("page", "integer")
    .addColumn("insights_only", "boolean", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull())
    .addColumn("deleted_at", "timestamptz")
    .addColumn("fields_updated_at", "jsonb", (col) => col.notNull())
    .addColumn("server_updated_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("reading_day_pkey", ["user_id", "id"])
    // Safety net behind the derived id (plan D1).
    .addUniqueConstraint("reading_day_book_day_key", ["user_id", "book_id", "read_on"])
    .addCheckConstraint("reading_day_page", sql`page IS NULL OR page >= 0`)
    .execute();
  await db.schema
    .createIndex("reading_day_user_server_updated_at_idx")
    .on("reading_day")
    .columns(["user_id", "server_updated_at"])
    .execute();

  await db.schema
    .createTable("reading_day_start")
    .addColumn("user_id", "uuid", (col) =>
      col.primaryKey().references("users.id").onDelete("cascade"),
    )
    .addColumn("started_at", "timestamptz", (col) => col.notNull())
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("reading_day_start").execute();
  await db.schema.dropTable("reading_day").execute();
}
