import type { Kysely } from "kysely";

import type { MagicLinkTokenRepository } from "../../application/ports/magic-link-token-repository";
import type { DB } from "./db-types";

export function createPostgresMagicLinkTokenRepository(db: Kysely<DB>): MagicLinkTokenRepository {
  return {
    async create(token) {
      await db
        .insertInto("magic_link_tokens")
        .values({
          id: token.id,
          email: token.email,
          token_hash: token.tokenHash,
          expires_at: token.expiresAt,
          consumed_at: token.consumedAt,
        })
        .execute();
    },

    async consume(tokenHash, now) {
      return await db.transaction().execute(async (trx) => {
        const row = await trx
          .selectFrom("magic_link_tokens")
          .selectAll()
          .where("token_hash", "=", tokenHash)
          .forUpdate()
          .executeTakeFirst();

        if (
          !row ||
          row.consumed_at !== null ||
          new Date(row.expires_at).getTime() <= now.getTime()
        ) {
          return null;
        }

        await trx
          .updateTable("magic_link_tokens")
          .set({ consumed_at: now })
          .where("token_hash", "=", tokenHash)
          .execute();

        return { email: row.email };
      });
    },

    async findByTokenHash(tokenHash) {
      const row = await db
        .selectFrom("magic_link_tokens")
        .selectAll()
        .where("token_hash", "=", tokenHash)
        .executeTakeFirst();
      if (!row) return null;
      return {
        id: row.id,
        email: row.email,
        tokenHash: row.token_hash,
        expiresAt: new Date(row.expires_at),
        consumedAt: row.consumed_at === null ? null : new Date(row.consumed_at),
      };
    },

    async deleteExpiredBefore(cutoff) {
      await db.deleteFrom("magic_link_tokens").where("expires_at", "<", cutoff).execute();
    },
  };
}
