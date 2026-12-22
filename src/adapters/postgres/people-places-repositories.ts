import type { Kysely, Transaction } from "kysely";

import type {
  PeoplePlacesServerRepository,
  PeoplePlacesServerTransaction,
} from "@/application/ports/people-places-repositories";
import { personWireSchema, type PersonWire } from "@/domain/person";
import { placeWireSchema, type PlaceWire } from "@/domain/place";
import type { DB } from "./db-types";
import { toJsonColumn } from "./json-row-utils";
import { pushTransactions } from "./push-transactions";

/**
 * Postgres side of 017 (`person`, `place`). Wire keys equal column names, so rows map 1:1 apart
 * from timestamps and jsonb. Every query is scoped to the session user.
 */

type Row = Record<string, unknown>;
type Table = "person" | "place";
type GenericDb = Record<Table, Row>;
type DbOrTrx = Kysely<GenericDb> | Transaction<GenericDb>;

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function rowToWire(row: Row): Row {
  const { user_id, ...rest } = row;
  void user_id;
  const wire: Row = { ...rest };
  for (const column of ["created_at", "deleted_at"]) {
    if (wire[column] !== null && wire[column] !== undefined) wire[column] = toIso(wire[column]);
  }
  wire.fields_updated_at = (wire.fields_updated_at ?? {}) as Row;
  wire.server_updated_at = toIso(row.server_updated_at);
  return wire;
}

const toPerson = (row: Row): PersonWire => personWireSchema.parse(rowToWire(row));
const toPlace = (row: Row): PlaceWire => placeWireSchema.parse(rowToWire(row));

function wireToRow(userId: string, wire: Row): Row {
  return {
    ...wire,
    user_id: userId,
    server_updated_at:
      (wire.server_updated_at as string | null | undefined) ?? new Date().toISOString(),
    fields_updated_at: toJsonColumn(wire.fields_updated_at),
  };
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
  const values = wireToRow(userId, wire);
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

function transactionRepo(trx: DbOrTrx): PeoplePlacesServerTransaction {
  return {
    async findPersons(userId, ids) {
      return (await selectByIds(trx, "person", userId, ids)).map(toPerson);
    },

    async findPlaces(userId, ids) {
      return (await selectByIds(trx, "place", userId, ids)).map(toPlace);
    },

    async upsertPerson(userId, wire) {
      const stamp = await upsertRow(trx, "person", userId, wire as unknown as Row);
      return personWireSchema.parse({ ...wire, server_updated_at: stamp });
    },

    async upsertPlace(userId, wire) {
      const stamp = await upsertRow(trx, "place", userId, wire as unknown as Row);
      return placeWireSchema.parse({ ...wire, server_updated_at: stamp });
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

export function createPostgresPeoplePlacesRepository(
  database: Kysely<DB>,
): PeoplePlacesServerRepository {
  const db = database as unknown as Kysely<GenericDb>;
  return {
    ...pushTransactions(db, "people-places", transactionRepo),

    async pullPersonsSince(userId, since, limit) {
      return (await pullSince(db, "person", userId, since, limit)).map(toPerson);
    },

    async pullPlacesSince(userId, since, limit) {
      return (await pullSince(db, "place", userId, since, limit)).map(toPlace);
    },
  };
}
