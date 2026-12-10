import { type Kysely, sql } from "kysely";

/**
 * Sign-in codes (contracts/auth-api.md): the six-digit code mailed with each magic link is a
 * second way to consume the same token. Additive only: a nullable hash (tokens sent before
 * this migration have none and keep working by link) and an attempt counter defaulting to 0
 * (a constant default, so PostgreSQL adds it without rewriting the table).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("magic_link_tokens").addColumn("code_hash", "text").execute();
  await db.schema
    .alterTable("magic_link_tokens")
    .addColumn("code_attempts", "integer", (col) => col.notNull().defaultTo(0))
    .execute();
  await db.schema
    .alterTable("magic_link_tokens")
    .addCheckConstraint("magic_link_tokens_code_attempts", sql`code_attempts >= 0`)
    .execute();
  // A code is checked against the newest unexpired token of an email.
  await db.schema
    .createIndex("magic_link_tokens_email_expires_at_idx")
    .on("magic_link_tokens")
    .columns(["email", "expires_at"])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropIndex("magic_link_tokens_email_expires_at_idx").execute();
  await db.schema
    .alterTable("magic_link_tokens")
    .dropConstraint("magic_link_tokens_code_attempts")
    .execute();
  await db.schema.alterTable("magic_link_tokens").dropColumn("code_attempts").execute();
  await db.schema.alterTable("magic_link_tokens").dropColumn("code_hash").execute();
}
