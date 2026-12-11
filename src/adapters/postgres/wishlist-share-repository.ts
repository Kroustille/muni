import type { Kysely, Selectable } from "kysely";

import type {
  WishlistShareRepository,
  WishlistShareRow,
} from "../../application/ports/wishlist-share-repository";
import type { DB, WishlistShares } from "./db-types";

const COLUMNS = [
  "user_id",
  "id",
  "token_hash",
  "display_name",
  "created_at",
  "expires_at",
] as const;

function toRow(row: Selectable<WishlistShares>): WishlistShareRow {
  return {
    userId: row.user_id,
    id: row.id,
    tokenHash: row.token_hash,
    displayName: row.display_name,
    createdAt: new Date(row.created_at),
    expiresAt: new Date(row.expires_at),
  };
}

/** `wishlist_shares` (018): at most one row per account, holding a token hash, never a token. */
export function createPostgresWishlistShareRepository(db: Kysely<DB>): WishlistShareRepository {
  return {
    async findByUser(userId) {
      const row = await db
        .selectFrom("wishlist_shares")
        .select(COLUMNS)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return row ? toRow(row) : null;
    },

    async findByTokenHash(tokenHash) {
      const row = await db
        .selectFrom("wishlist_shares")
        .select(COLUMNS)
        .where("token_hash", "=", tokenHash)
        .executeTakeFirst();
      return row ? toRow(row) : null;
    },

    async replaceForUser(row) {
      // The old hash goes in the same transaction: a regenerated-away link never works again.
      await db.transaction().execute(async (trx) => {
        await trx.deleteFrom("wishlist_shares").where("user_id", "=", row.userId).execute();
        await trx
          .insertInto("wishlist_shares")
          .values({
            user_id: row.userId,
            id: row.id,
            token_hash: row.tokenHash,
            display_name: row.displayName,
            created_at: row.createdAt,
            expires_at: row.expiresAt,
          })
          .execute();
      });
    },

    async rename(userId, displayName) {
      const row = await db
        .updateTable("wishlist_shares")
        .set({ display_name: displayName })
        .where("user_id", "=", userId)
        .returning(COLUMNS)
        .executeTakeFirst();
      return row ? toRow(row) : null;
    },

    async deleteForUser(userId) {
      await db.deleteFrom("wishlist_shares").where("user_id", "=", userId).execute();
    },
  };
}
