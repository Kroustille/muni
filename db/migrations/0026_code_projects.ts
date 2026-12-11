import { type Kysely, sql } from "kysely";

/**
 * 020 Projets de code: `code_project` and its one-progress-per-day `code_progress`. Additive (two
 * new tables, nothing else changes), so the previous release keeps serving while it applies.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable("code_project")
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("id", "uuid", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("url", "text")
    .addColumn("links", "jsonb", (col) => col.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn("archived_at", "timestamptz")
    .addColumn("created_at", "timestamptz", (col) => col.notNull())
    .addColumn("deleted_at", "timestamptz")
    .addColumn("fields_updated_at", "jsonb", (col) => col.notNull())
    .addColumn("server_updated_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("code_project_pkey", ["user_id", "id"])
    .addCheckConstraint("code_project_name_length", sql`char_length(btrim(name)) BETWEEN 1 AND 100`)
    .addCheckConstraint(
      "code_project_url",
      sql`url IS NULL OR (char_length(url) <= 2048 AND url ~* '^https?://')`,
    )
    .addCheckConstraint(
      "code_project_links",
      sql`jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 20`,
    )
    .execute();
  await db.schema
    .createIndex("code_project_user_server_updated_at_idx")
    .on("code_project")
    .columns(["user_id", "server_updated_at"])
    .execute();

  await db.schema
    .createTable("code_progress")
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("id", "uuid", (col) => col.notNull())
    .addColumn("project_id", "uuid", (col) => col.notNull())
    .addColumn("progress_on", "date", (col) => col.notNull())
    .addColumn("note", "text")
    .addColumn("created_at", "timestamptz", (col) => col.notNull())
    .addColumn("deleted_at", "timestamptz")
    .addColumn("fields_updated_at", "jsonb", (col) => col.notNull())
    .addColumn("server_updated_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("code_progress_pkey", ["user_id", "id"])
    // Scoped by user: a progress can only point at a project of the same account.
    .addForeignKeyConstraint(
      "code_progress_project_fkey",
      ["user_id", "project_id"],
      "code_project",
      ["user_id", "id"],
    )
    // Safety net behind the derived id (research R3).
    .addUniqueConstraint("code_progress_project_day_key", ["user_id", "project_id", "progress_on"])
    .addCheckConstraint("code_progress_note_length", sql`note IS NULL OR char_length(note) <= 280`)
    .execute();
  await db.schema
    .createIndex("code_progress_user_server_updated_at_idx")
    .on("code_progress")
    .columns(["user_id", "server_updated_at"])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("code_progress").execute();
  await db.schema.dropTable("code_project").execute();
}
