import { sql, type Kysely, type Transaction } from "kysely";

import type { PushTransactions } from "@/application/ports/push-transactions";

/** The groups that share one pull cursor: the tables one pull reads together. */
export type SyncGroup =
  | "items"
  | "cookbooks"
  | "book-quotes"
  | "movie-quotes"
  | "fitness"
  | "music-practice"
  | "plants-garden"
  | "memories-growth"
  | "code-projects"
  | "people-places"
  | "reading-days";

const lockKey = (group: SyncGroup, userId: string) =>
  sql`hashtextextended(${`muni:sync:${group}:${userId}`}, 0)`;

/**
 * `PushTransactions` on a PostgreSQL advisory lock per account and group. A push holds it from its
 * first statement; PostgreSQL releases it once the COMMIT is visible to new snapshots. A pull
 * takes it shared in a statement of its own: it waits for pushes, never for another pull, and
 * holds it for no longer than the wait.
 *
 * The lock comes before any row lock, and a waiting push holds nothing yet: no deadlock. A
 * waiting push keeps its connection, and the one it waits for already has its own.
 */
export function pushTransactions<D, Tx>(
  db: Kysely<D> | Transaction<D>,
  group: SyncGroup,
  repositoryOf: (trx: Transaction<D>) => Tx,
): PushTransactions<Tx> {
  return {
    transaction: (userId, fn) => {
      // Already in a push: same transaction, same lock.
      if (db.isTransaction) return fn(repositoryOf(db as Transaction<D>));
      return db.transaction().execute(async (trx) => {
        await sql`select pg_advisory_xact_lock(${lockKey(group, userId)})`.execute(trx);
        return fn(repositoryOf(trx));
      });
    },

    async settled(userId) {
      if (db.isTransaction) throw new Error("settled must run outside a transaction");
      await sql`select pg_advisory_xact_lock_shared(${lockKey(group, userId)})`.execute(db);
    },
  };
}
