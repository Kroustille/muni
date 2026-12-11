import type { Kysely } from "kysely";

/**
 * 019 Séances & progression (FR-034, FR-082): the global switch for progression suggestions.
 * Additive and safe while the previous release still serves: the column is `NOT NULL` with a
 * default (on), and the previous code lists its columns on insert, so it never names this one.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("fitness_user_settings")
    .addColumn("progression_suggestions_enabled", "boolean", (column) =>
      column.notNull().defaultTo(true),
    )
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("fitness_user_settings")
    .dropColumn("progression_suggestions_enabled")
    .execute();
}
