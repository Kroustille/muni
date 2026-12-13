import type { Insertable, Kysely, Selectable, Transaction } from "kysely";

import type { ServerMusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import {
  compositionSessionToWire,
  wireToCompositionSession,
  type CompositionSession,
  type CompositionSessionWire,
} from "@/domain/music-practice/composition-session";
import type { DB, MusicCompositionSession as SessionRow } from "./db-types";
import { toIso, toJsonColumn } from "./music-practice-row-utils";

type DbOrTrx = Kysely<DB> | Transaction<DB>;

const isoOrNull = (value: Date | string | null): string | null =>
  value === null ? null : toIso(value);

function toDomain(row: Selectable<SessionRow>): CompositionSession {
  return wireToCompositionSession({
    id: row.id,
    composition_id: row.composition_id,
    date: row.date,
    started_at: isoOrNull(row.started_at),
    ended_at: isoOrNull(row.ended_at),
    duration_minutes: row.duration_minutes,
    objective: row.objective,
    objective_reached: row.objective_reached,
    stage: row.stage as CompositionSessionWire["stage"],
    approach: row.approach as CompositionSessionWire["approach"],
    note: row.note,
    deleted_at: isoOrNull(row.deleted_at),
    fields_updated_at: row.fields_updated_at as CompositionSessionWire["fields_updated_at"],
    server_updated_at: toIso(row.server_updated_at),
  });
}

function toRow(
  userId: string,
  session: CompositionSession,
  serverUpdatedAt: string,
): Insertable<SessionRow> {
  return {
    user_id: userId,
    id: session.id,
    composition_id: session.compositionId,
    date: session.date,
    started_at: session.startedAt,
    ended_at: session.endedAt,
    duration_minutes: session.durationMinutes,
    objective: session.objective,
    objective_reached: session.objectiveReached,
    stage: session.stage,
    approach: session.approach,
    note: session.note,
    deleted_at: session.deletedAt,
    fields_updated_at: toJsonColumn(compositionSessionToWire(session).fields_updated_at),
    server_updated_at: serverUpdatedAt,
  };
}

function createRepo(
  db: DbOrTrx,
  inTransaction: boolean,
): ServerMusicPracticeCompositionSessionRepository {
  return {
    transaction: (fn) => {
      if (inTransaction) return fn(createRepo(db, true));
      return db.transaction().execute(async (trx) => fn(createRepo(trx, true)));
    },

    async findByIds(userId, ids) {
      if (!inTransaction) throw new Error("findByIds must run inside transaction");
      if (ids.length === 0) return [];
      const rows = await db
        .selectFrom("music_composition_session")
        .selectAll()
        .where("user_id", "=", userId)
        .where("id", "in", ids)
        .forUpdate()
        .execute();
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.filter((id) => byId.has(id)).map((id) => toDomain(byId.get(id)!));
    },

    async upsert(userId, session, serverTime) {
      if (!inTransaction) throw new Error("upsert must run inside transaction");
      const serverUpdatedAt = serverTime ?? new Date().toISOString();
      const values = toRow(userId, session, serverUpdatedAt);
      await db
        .insertInto("music_composition_session")
        .values(values)
        .onConflict((oc) =>
          oc.columns(["user_id", "id"]).doUpdateSet({
            composition_id: values.composition_id,
            date: values.date,
            started_at: values.started_at,
            ended_at: values.ended_at,
            duration_minutes: values.duration_minutes,
            objective: values.objective,
            objective_reached: values.objective_reached,
            stage: values.stage,
            approach: values.approach,
            note: values.note,
            deleted_at: values.deleted_at,
            fields_updated_at: values.fields_updated_at,
            server_updated_at: values.server_updated_at,
          }),
        )
        .execute();
      return session;
    },

    async pullSince(userId, since, limit) {
      let query = db
        .selectFrom("music_composition_session")
        .selectAll()
        .where("user_id", "=", userId)
        .orderBy("server_updated_at", "asc")
        .orderBy("id", "asc")
        .limit(limit);
      if (since !== null) query = query.where("server_updated_at", ">", since);
      return (await query.execute()).map((row) => ({
        ...toDomain(row),
        serverUpdatedAt: toIso(row.server_updated_at),
      }));
    },
  };
}

export function createPostgresMusicPracticeCompositionSessionRepository(
  db: Kysely<DB>,
): ServerMusicPracticeCompositionSessionRepository {
  return createRepo(db, false);
}
