import { sql, type Kysely, type Selectable, type Transaction } from "kysely";

import type {
  ReadingDaysServerRepository,
  ReadingDaysServerTransaction,
} from "@/application/ports/reading-days-repositories";
import { readingDayWireSchema, type ReadingDayWire } from "@/domain/reading-day";
import type { DB, ReadingDay as ReadingDayTable } from "./db-types";
import { toJsonColumn } from "./json-row-utils";
import { pushTransactions } from "./push-transactions";

/**
 * Postgres side of 026 (`reading_day`, `reading_day_start`). Wire keys equal column names, and the
 * `date` column already reads as `YYYY-MM-DD` text (pg-types.ts). Every query is scoped to the
 * session user.
 */

type DbOrTrx = Kysely<DB> | Transaction<DB>;

function toWire(row: Selectable<ReadingDayTable>): ReadingDayWire {
  const { user_id: _user, ...rest } = row;
  void _user;
  return readingDayWireSchema.parse({
    ...rest,
    created_at: row.created_at.toISOString(),
    deleted_at: row.deleted_at?.toISOString() ?? null,
    server_updated_at: row.server_updated_at.toISOString(),
  });
}

async function findStart(db: DbOrTrx, userId: string): Promise<string | null> {
  const row = await db
    .selectFrom("reading_day_start")
    .select("started_at")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return row?.started_at.toISOString() ?? null;
}

function transactionRepo(trx: Transaction<DB>): ReadingDaysServerTransaction {
  return {
    async findDays(userId, ids) {
      if (ids.length === 0) return [];
      const rows = await trx
        .selectFrom("reading_day")
        .selectAll()
        .where("user_id", "=", userId)
        .where("id", "in", ids)
        .forUpdate()
        .execute();
      return rows.map(toWire);
    },

    async upsertDay(userId, wire) {
      const { id, server_updated_at, fields_updated_at, ...columns } = wire;
      const values = {
        ...columns,
        fields_updated_at: toJsonColumn(fields_updated_at),
        server_updated_at: server_updated_at ?? new Date().toISOString(),
      };
      await trx
        .insertInto("reading_day")
        .values({ user_id: userId, id, ...values })
        .onConflict((oc) => oc.columns(["user_id", "id"]).doUpdateSet(values))
        .execute();
      return { ...wire, server_updated_at: values.server_updated_at };
    },

    async keepEarliestStart(userId, startedAt) {
      const row = await trx
        .insertInto("reading_day_start")
        .values({ user_id: userId, started_at: startedAt })
        .onConflict((oc) =>
          oc.column("user_id").doUpdateSet({
            started_at: sql`least(reading_day_start.started_at, excluded.started_at)`,
          }),
        )
        .returning("started_at")
        .executeTakeFirstOrThrow();
      return row.started_at.toISOString();
    },

    findStart: (userId) => findStart(trx, userId),
  };
}

export function createPostgresReadingDaysRepository(db: Kysely<DB>): ReadingDaysServerRepository {
  return {
    ...pushTransactions(db, "reading-days", transactionRepo),

    async pullDaysSince(userId, since, limit) {
      let query = db
        .selectFrom("reading_day")
        .selectAll()
        .where("user_id", "=", userId)
        .orderBy("server_updated_at", "asc")
        .orderBy("id", "asc")
        .limit(limit);
      if (since !== null) query = query.where("server_updated_at", ">", since);
      return (await query.execute()).map(toWire);
    },

    findStart: (userId) => findStart(db, userId),
  };
}
