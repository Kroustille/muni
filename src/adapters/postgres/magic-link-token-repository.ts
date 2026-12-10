import type { Kysely, Selectable } from "kysely";

import type {
  MagicLinkToken,
  MagicLinkTokenRepository,
} from "../../application/ports/magic-link-token-repository";
import { isMagicLinkTokenUsable } from "../../domain/sign-in-code";
import type { DB, MagicLinkTokens } from "./db-types";

function toToken(row: Selectable<MagicLinkTokens>): MagicLinkToken {
  return {
    id: row.id,
    email: row.email,
    tokenHash: row.token_hash,
    codeHash: row.code_hash,
    codeAttempts: row.code_attempts,
    expiresAt: new Date(row.expires_at),
    consumedAt: row.consumed_at === null ? null : new Date(row.consumed_at),
  };
}

export function createPostgresMagicLinkTokenRepository(db: Kysely<DB>): MagicLinkTokenRepository {
  /** Locks the row, checks it with `usable`, marks it consumed: one winner among concurrent calls. */
  async function consumeIf(
    tokenHash: string,
    now: Date,
    usable: (token: MagicLinkToken) => boolean,
  ): Promise<{ email: string } | null> {
    return await db.transaction().execute(async (trx) => {
      const row = await trx
        .selectFrom("magic_link_tokens")
        .selectAll()
        .where("token_hash", "=", tokenHash)
        .forUpdate()
        .executeTakeFirst();

      if (!row || !usable(toToken(row))) return null;

      await trx
        .updateTable("magic_link_tokens")
        .set({ consumed_at: now })
        .where("token_hash", "=", tokenHash)
        .execute();

      return { email: row.email };
    });
  }

  return {
    async create(token) {
      await db
        .insertInto("magic_link_tokens")
        .values({
          id: token.id,
          email: token.email,
          token_hash: token.tokenHash,
          code_hash: token.codeHash,
          code_attempts: token.codeAttempts,
          expires_at: token.expiresAt,
          consumed_at: token.consumedAt,
        })
        .execute();
    },

    async consume(tokenHash, now) {
      return consumeIf(tokenHash, now, (token) => isMagicLinkTokenUsable(token, now));
    },

    async countCodeAttempt(email, now) {
      // One statement: the row lock serializes concurrent attempts, each reads its own count.
      const row = await db
        .updateTable("magic_link_tokens")
        .set((eb) => ({ code_attempts: eb("code_attempts", "+", 1) }))
        .where("id", "=", (eb) =>
          eb
            .selectFrom("magic_link_tokens")
            .select("id")
            .where("email", "=", email)
            .where("expires_at", ">", now)
            .orderBy("expires_at", "desc")
            .orderBy("id", "desc")
            .limit(1),
        )
        .returningAll()
        .executeTakeFirst();
      return row ? toToken(row) : null;
    },

    async consumeWithCode(tokenHash, now) {
      // The attempt budget was checked on the count that led here.
      return consumeIf(
        tokenHash,
        now,
        (token) => token.consumedAt === null && token.expiresAt.getTime() > now.getTime(),
      );
    },

    async findByTokenHash(tokenHash) {
      const row = await db
        .selectFrom("magic_link_tokens")
        .selectAll()
        .where("token_hash", "=", tokenHash)
        .executeTakeFirst();
      return row ? toToken(row) : null;
    },

    async deleteExpiredBefore(cutoff) {
      await db.deleteFrom("magic_link_tokens").where("expires_at", "<", cutoff).execute();
    },
  };
}
