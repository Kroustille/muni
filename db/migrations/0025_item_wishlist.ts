import { type Kysely, sql } from "kysely";

/**
 * « Pas encore chez moi » and the private gift-list link (018). Additive and safe while the
 * previous release still serves: `items.not_owned` has a constant default (no table rewrite),
 * the old code never names it and its upsert keeps it, and the check accepts every row it
 * writes; `wishlist_shares` is a new server-only table the old code ignores.
 *
 * A share row stores only the random share id and the SHA-256 hex of the HMAC-derived token,
 * never the token itself nor the key (SHARE_LINK_SECRET lives outside the database).
 */
const WISHLIST_TYPES_CHECK = sql`not_owned = false OR type::text IN ('book')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("items")
    .addColumn("not_owned", "boolean", (column) => column.notNull().defaultTo(false))
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_wishlist_types", WISHLIST_TYPES_CHECK)
    .execute();

  await db.schema
    .createTable("wishlist_shares")
    .addColumn("user_id", "uuid", (column) =>
      column.notNull().references("users.id").onDelete("cascade"),
    )
    .addColumn("id", "uuid", (column) => column.notNull())
    .addColumn("token_hash", "text", (column) => column.notNull())
    .addColumn("display_name", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("expires_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("wishlist_shares_pkey", ["user_id", "id"])
    .addUniqueConstraint("wishlist_shares_token_hash_key", ["token_hash"])
    .addUniqueConstraint("wishlist_shares_user_key", ["user_id"])
    .addCheckConstraint("wishlist_shares_token_hash_format", sql`token_hash ~ '^[0-9a-f]{64}$'`)
    .addCheckConstraint(
      "wishlist_shares_display_name",
      sql`char_length(btrim(display_name)) BETWEEN 1 AND 60`,
    )
    .addCheckConstraint("wishlist_shares_expiry", sql`expires_at > created_at`)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable("wishlist_shares").execute();
  await db.schema.alterTable("items").dropConstraint("items_wishlist_types").execute();
  await db.schema.alterTable("items").dropColumn("not_owned").execute();
}
