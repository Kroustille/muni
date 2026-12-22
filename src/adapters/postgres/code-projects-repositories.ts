import type { Kysely, Transaction } from "kysely";

import type {
  CodeProjectsServerRepository,
  CodeProjectsServerTransaction,
} from "@/application/ports/code-projects-repositories";
import { codeProjectWireSchema, type CodeProjectWire } from "@/domain/code-project";
import { codeProgressWireSchema, type CodeProgressWire } from "@/domain/code-progress";
import type { DB } from "./db-types";
import { toJsonArray, toJsonColumn } from "./json-row-utils";
import { pushTransactions } from "./push-transactions";

/**
 * Postgres side of 020 (`code_project`, `code_progress`). Wire keys equal column names, so rows
 * map 1:1 apart from timestamps and jsonb; `date` columns already read as `YYYY-MM-DD` text
 * (pg-types.ts). Every query is scoped to the session user.
 */

type Row = Record<string, unknown>;
type Table = "code_project" | "code_progress";
type GenericDb = Record<Table, Row>;
type DbOrTrx = Kysely<GenericDb> | Transaction<GenericDb>;

const TIMESTAMPS: Record<Table, readonly string[]> = {
  code_project: ["archived_at", "created_at", "deleted_at"],
  code_progress: ["created_at", "deleted_at"],
};

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function rowToWire(table: Table, row: Row): Row {
  const { user_id, ...rest } = row;
  void user_id;
  const wire: Row = { ...rest };
  for (const column of TIMESTAMPS[table]) {
    if (wire[column] !== null && wire[column] !== undefined) wire[column] = toIso(wire[column]);
  }
  if (table === "code_project") wire.links = toJsonArray(wire.links);
  wire.fields_updated_at = (wire.fields_updated_at ?? {}) as Row;
  wire.server_updated_at = toIso(row.server_updated_at);
  return wire;
}

const toProject = (row: Row): CodeProjectWire =>
  codeProjectWireSchema.parse(rowToWire("code_project", row));
const toProgress = (row: Row): CodeProgressWire =>
  codeProgressWireSchema.parse(rowToWire("code_progress", row));

function wireToRow(table: Table, userId: string, wire: Row): Row {
  const row: Row = {
    ...wire,
    user_id: userId,
    server_updated_at:
      (wire.server_updated_at as string | null | undefined) ?? new Date().toISOString(),
    fields_updated_at: toJsonColumn(wire.fields_updated_at),
  };
  if (table === "code_project") row.links = toJsonColumn(wire.links);
  return row;
}

async function selectByIds(db: DbOrTrx, table: Table, userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .selectFrom(table)
    .selectAll()
    .where("user_id", "=", userId)
    .where("id", "in", ids)
    .forUpdate()
    .execute();
}

async function upsertRow(db: DbOrTrx, table: Table, userId: string, wire: Row): Promise<string> {
  const values = wireToRow(table, userId, wire);
  const { user_id, id, ...updates } = values;
  void user_id;
  void id;
  await db
    .insertInto(table)
    .values(values)
    .onConflict((oc) => oc.columns(["user_id", "id"]).doUpdateSet(updates))
    .execute();
  return values.server_updated_at as string;
}

function transactionRepo(trx: DbOrTrx): CodeProjectsServerTransaction {
  return {
    async findProjects(userId, ids) {
      return (await selectByIds(trx, "code_project", userId, ids)).map(toProject);
    },

    async findProgress(userId, ids) {
      return (await selectByIds(trx, "code_progress", userId, ids)).map(toProgress);
    },

    async existingProjectIds(userId, projectIds) {
      if (projectIds.length === 0) return new Set();
      const rows = await trx
        .selectFrom("code_project")
        .select("id")
        .where("user_id", "=", userId)
        .where("id", "in", projectIds)
        .execute();
      return new Set(rows.map((row) => String(row.id)));
    },

    async upsertProject(userId, wire) {
      const stamp = await upsertRow(trx, "code_project", userId, wire as unknown as Row);
      return codeProjectWireSchema.parse({ ...wire, server_updated_at: stamp });
    },

    async upsertProgress(userId, wire) {
      const stamp = await upsertRow(trx, "code_progress", userId, wire as unknown as Row);
      return codeProgressWireSchema.parse({ ...wire, server_updated_at: stamp });
    },
  };
}

async function pullSince(
  db: DbOrTrx,
  table: Table,
  userId: string,
  since: Date | null,
  limit: number,
): Promise<Row[]> {
  let query = db
    .selectFrom(table)
    .selectAll()
    .where("user_id", "=", userId)
    .orderBy("server_updated_at", "asc")
    .orderBy("id", "asc")
    .limit(limit);
  if (since !== null) query = query.where("server_updated_at", ">", since);
  return query.execute();
}

export function createPostgresCodeProjectsRepository(
  database: Kysely<DB>,
): CodeProjectsServerRepository {
  const db = database as unknown as Kysely<GenericDb>;
  return {
    ...pushTransactions(db, "code-projects", transactionRepo),

    async pullProjectsSince(userId, since, limit) {
      return (await pullSince(db, "code_project", userId, since, limit)).map(toProject);
    },

    async pullProgressSince(userId, since, limit) {
      return (await pullSince(db, "code_progress", userId, since, limit)).map(toProgress);
    },
  };
}
