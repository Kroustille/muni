import { type Kysely, sql } from "kysely";

/**
 * 022 Suivi de composition (data-model § Postgres migration): seven nullable columns on
 * `music_composition` (one `NOT NULL` with a constant default, so no table rewrite) and the new
 * `music_composition_session` table. Additive and safe while the previous release serves: its
 * inserts and upserts never name the new columns, every row it writes passes the new checks
 * (no stage, no release date, the default checklist), and it never reads the new table.
 */

const STAGES = sql`('idea','development','sound_design','arrangement','mixing','mastering','released')`;
const APPROACHES = sql`('loop_eight_bars','reference_track','other_element','separate_sound_design','take_break')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("music_composition")
    .addColumn("stage", "varchar(32)")
    .addColumn("released_on", "date")
    .addColumn("checklist", "jsonb", (col) =>
      col.notNull().defaultTo(sql`'{"done":[],"own":[]}'::jsonb`),
    )
    .addColumn("next_objective", "text")
    .addColumn("focus_pinned_at", "timestamptz")
    .addColumn("stall_reminded_on", "date")
    .addColumn("stall_snoozed_until", "date")
    .execute();

  await db.schema
    .alterTable("music_composition")
    .addCheckConstraint("music_composition_stage", sql`stage IS NULL OR stage IN ${STAGES}`)
    .execute();
  await db.schema
    .alterTable("music_composition")
    .addCheckConstraint(
      "music_composition_released",
      sql`(stage IS NOT DISTINCT FROM 'released') = (released_on IS NOT NULL)`,
    )
    .execute();
  await db.schema
    .alterTable("music_composition")
    .addCheckConstraint(
      "music_composition_next_objective",
      sql`next_objective IS NULL OR char_length(next_objective) BETWEEN 1 AND 200`,
    )
    .execute();
  await db.schema
    .alterTable("music_composition")
    .addCheckConstraint("music_composition_checklist", sql`jsonb_typeof(checklist) = 'object'`)
    .execute();

  await db.schema
    .createTable("music_composition_session")
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("id", "uuid", (col) => col.notNull())
    // No foreign key (research R4): tables are pushed in parallel transactions.
    .addColumn("composition_id", "uuid", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("started_at", "timestamptz")
    .addColumn("ended_at", "timestamptz")
    .addColumn("duration_minutes", "integer")
    .addColumn("objective", "text")
    .addColumn("objective_reached", "boolean")
    .addColumn("stage", "varchar(32)")
    .addColumn("approach", "varchar(32)")
    .addColumn("note", "text")
    .addColumn("deleted_at", "timestamptz")
    .addColumn("fields_updated_at", "jsonb", (col) => col.notNull())
    .addColumn("server_updated_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("music_composition_session_pkey", ["user_id", "id"])
    .addCheckConstraint(
      "music_composition_session_duration",
      sql`duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 720`,
    )
    .addCheckConstraint(
      "music_composition_session_timer",
      sql`(ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at))
        AND NOT (started_at IS NOT NULL AND ended_at IS NULL AND duration_minutes IS NOT NULL)`,
    )
    .addCheckConstraint(
      "music_composition_session_stage",
      sql`stage IS NULL OR stage IN ${STAGES}`,
    )
    .addCheckConstraint(
      "music_composition_session_approach",
      sql`approach IS NULL OR approach IN ${APPROACHES}`,
    )
    .addCheckConstraint(
      "music_composition_session_objective",
      sql`objective IS NULL OR char_length(objective) BETWEEN 1 AND 200`,
    )
    .addCheckConstraint(
      "music_composition_session_note",
      sql`note IS NULL OR char_length(note) <= 2000`,
    )
    .execute();
  await db.schema
    .createIndex("music_composition_session_user_server_updated_at_idx")
    .on("music_composition_session")
    .columns(["user_id", "server_updated_at"])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("music_composition_session").execute();
  for (const constraint of [
    "music_composition_checklist",
    "music_composition_next_objective",
    "music_composition_released",
    "music_composition_stage",
  ]) {
    await db.schema.alterTable("music_composition").dropConstraint(constraint).execute();
  }
  await db.schema
    .alterTable("music_composition")
    .dropColumn("stall_snoozed_until")
    .dropColumn("stall_reminded_on")
    .dropColumn("focus_pinned_at")
    .dropColumn("next_objective")
    .dropColumn("checklist")
    .dropColumn("released_on")
    .dropColumn("stage")
    .execute();
}
