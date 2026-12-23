import { z } from "zod";

import { deterministicUuid } from "@/domain/deterministic-uuid";
import { mergeLwwWire } from "@/domain/fitness/merge-lww";
import type { MusicComposition } from "@/domain/music-composition";
import { knownFieldStamps } from "@/domain/wire-tolerance";

import { compositionApproachSchema, type CompositionApproach } from "./composition-approaches";
import { compositionStageSchema, type CompositionStage } from "./composition-stage";

const timestamp = z.iso.datetime({ offset: true });
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A session left running this long asks for its duration instead of proposing one (R5). */
export const TIMER_LEFT_RUNNING_MINUTES = 240;
/** From this elapsed time the running card adds its quiet line (R5). */
export const SESSION_TARGET_MINUTES = 90;
export const SESSION_DURATION_MIN = 1;
export const SESSION_DURATION_MAX = 720;
export const SESSION_OBJECTIVE_MAX = 200;
export const SESSION_NOTE_MAX = 2000;

/**
 * A working session on a composition (022 FR-020, data-model § Composition session). Every field
 * but the day is optional; a timer session carries its start instant, and its stop once ended.
 */
export type CompositionSession = {
  id: string;
  compositionId: string;
  /** Europe/Paris day: the timer's start day, or the chosen day of a manual session. */
  date: string;
  startedAt: string | null;
  /** Written with `durationMinutes` under one stamp (R7). */
  endedAt: string | null;
  durationMinutes: number | null;
  objective: string | null;
  objectiveReached: boolean | null;
  stage: CompositionStage | null;
  approach: CompositionApproach | null;
  note: string | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

const sessionShape = {
  id: z.uuid(),
  compositionId: z.uuid(),
  date: calendarDate,
  startedAt: timestamp.nullable(),
  endedAt: timestamp.nullable(),
  durationMinutes: z.number().int().min(SESSION_DURATION_MIN).max(SESSION_DURATION_MAX).nullable(),
  objective: z.string().trim().min(1).max(SESSION_OBJECTIVE_MAX).nullable(),
  objectiveReached: z.boolean().nullable(),
  stage: compositionStageSchema.nullable(),
  approach: compositionApproachSchema.nullable(),
  note: z.string().max(SESSION_NOTE_MAX).nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

/** What the use cases write: strict, a device never stores a key it does not know. */
export const compositionSessionSchema = z.strictObject(sessionShape);
/** The pull-path reader: a key from a later server is dropped with its stamp (R17). */
const pulledSessionSchema = z.object(sessionShape);
const SESSION_FIELDS: ReadonlySet<string> = new Set(Object.keys(sessionShape));

export const compositionSessionWireSchema = z.strictObject({
  id: sessionShape.id,
  composition_id: sessionShape.compositionId,
  date: sessionShape.date,
  started_at: sessionShape.startedAt,
  ended_at: sessionShape.endedAt,
  duration_minutes: sessionShape.durationMinutes,
  objective: sessionShape.objective,
  objective_reached: sessionShape.objectiveReached,
  stage: sessionShape.stage,
  approach: sessionShape.approach,
  note: sessionShape.note,
  deleted_at: sessionShape.deletedAt,
  fields_updated_at: sessionShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});
export type CompositionSessionWire = z.infer<typeof compositionSessionWireSchema>;

const SNAKE: Record<string, string> = {
  compositionId: "composition_id",
  startedAt: "started_at",
  endedAt: "ended_at",
  durationMinutes: "duration_minutes",
  objectiveReached: "objective_reached",
  deletedAt: "deleted_at",
};
const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));
const snakeOf = (field: string): string => SNAKE[field] ?? field;
const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export function compositionSessionToWire(
  session: CompositionSession,
  serverUpdatedAt: string | null = null,
): CompositionSessionWire {
  const { fieldsUpdatedAt, ...rest } = session;
  const plain = { ...rest } as Record<string, unknown>;
  delete plain.legacy;
  return {
    ...(mapKeys(plain, snakeOf) as Omit<
      CompositionSessionWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

/** Reads a wire row (pull or database); unknown keys and their stamps are dropped (R17). */
export function wireToCompositionSession(wire: CompositionSessionWire): CompositionSession {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledSessionSchema.parse({
    ...mapKeys(rest as Record<string, unknown>, camelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, camelOf), SESSION_FIELDS),
  }) as CompositionSession;
}

export const MERGED_SESSION_FIELDS = [
  "composition_id",
  "date",
  "started_at",
  "ended_at",
  "duration_minutes",
  "objective",
  "objective_reached",
  "stage",
  "approach",
  "note",
  "deleted_at",
] as const satisfies readonly (keyof CompositionSessionWire)[];

/** Per-field LWW; the stop pair shares one stamp, so it always comes from one device (R7). */
export function mergeCompositionSession(
  local: CompositionSessionWire,
  remote: CompositionSessionWire,
): CompositionSessionWire {
  return mergeLwwWire(local, remote, MERGED_SESSION_FIELDS);
}

/** Cross-field rules (data-model § Cross-field rules); `today` is the latest day accepted. */
export function validateCompositionSession(
  session: Pick<CompositionSession, "date" | "startedAt" | "endedAt" | "durationMinutes">,
  today?: string,
): string | null {
  if (session.endedAt !== null && session.startedAt === null) return "endedAt requires startedAt";
  if (
    session.endedAt !== null &&
    session.startedAt !== null &&
    Date.parse(session.endedAt) < Date.parse(session.startedAt)
  ) {
    return "endedAt before startedAt";
  }
  if (session.startedAt !== null && session.endedAt === null && session.durationMinutes !== null) {
    return "a running session has no duration";
  }
  if (today !== undefined && session.date > today) return "date cannot be in the future";
  return null;
}

/** Why « Début » (or « Jour ») and « Durée » can't be written as they are (028 FR-016). */
export type SessionTimingIssue =
  | "day_missing"
  | "day_future"
  | "start_missing"
  | "start_future"
  | "start_after_end"
  | "duration_missing"
  | "duration_range";

/**
 * What an edit makes of a session's day, start and duration; `timer`: it was started by a timer.
 * A running session has no duration to check.
 */
export function sessionTimingIssue(
  session: Pick<CompositionSession, "date" | "startedAt" | "endedAt" | "durationMinutes">,
  { timer, nowMs, today }: { timer: boolean; nowMs: number; today: string },
): SessionTimingIssue | null {
  const { date, startedAt, endedAt, durationMinutes } = session;
  if (timer) {
    if (startedAt === null) return "start_missing";
    if (Date.parse(startedAt) > nowMs) return "start_future";
    if (endedAt === null) return null;
    if (Date.parse(startedAt) > Date.parse(endedAt)) return "start_after_end";
    if (durationMinutes === null) return "duration_missing";
  } else {
    if (!calendarDate.safeParse(date).success) return "day_missing";
    if (date > today) return "day_future";
  }
  if (durationMinutes === null) return null;
  const whole =
    Number.isInteger(durationMinutes) &&
    durationMinutes >= SESSION_DURATION_MIN &&
    durationMinutes <= SESSION_DURATION_MAX;
  return whole ? null : "duration_range";
}

/** A stored session, or an old note read as one (`legacy`). */
export type CompositionSessionView = CompositionSession & { legacy?: boolean };

/** Started, not stopped, not deleted (FR-021). */
export function isRunningSession(
  session: Pick<CompositionSession, "startedAt" | "endedAt" | "deletedAt">,
): boolean {
  return session.startedAt !== null && session.endedAt === null && session.deletedAt === null;
}

/** Whole minutes since the start, never below 0 (a start from a clock ahead of this one). */
export function elapsedMinutes(startedAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(startedAt)) / 60_000));
}

/** A running session past 4 hours: its duration is asked, never invented (FR-026). */
export function isLeftRunning(
  session: Pick<CompositionSession, "startedAt" | "endedAt" | "deletedAt">,
  nowMs: number,
): boolean {
  return (
    isRunningSession(session) &&
    elapsedMinutes(session.startedAt!, nowMs) > TIMER_LEFT_RUNNING_MINUTES
  );
}

/** The quiet 90-minute line shows from 90 minutes until the session counts as left running. */
export function showsGoodLength(elapsed: number): boolean {
  return elapsed >= SESSION_TARGET_MINUTES && elapsed <= TIMER_LEFT_RUNNING_MINUTES;
}

export function clampDuration(minutes: number): number {
  return Math.min(SESSION_DURATION_MAX, Math.max(SESSION_DURATION_MIN, Math.round(minutes)));
}

/**
 * The duration the end sheet proposes for a stop at `stopMs` (FR-025): the elapsed time rounded to
 * the minute, 1 to 720; none when the session counts as left running (FR-026).
 */
export function proposedDurationMinutes(startedAt: string, stopMs: number): number | null {
  if (elapsedMinutes(startedAt, stopMs) > TIMER_LEFT_RUNNING_MINUTES) return null;
  return clampDuration((stopMs - Date.parse(startedAt)) / 60_000);
}

/** History order (FR-032): newest day first, then the later start (none last), then the id. */
export function compareSessionHistory(
  a: Pick<CompositionSession, "date" | "startedAt" | "id">,
  b: Pick<CompositionSession, "date" | "startedAt" | "id">,
): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.startedAt !== b.startedAt) {
    if (a.startedAt === null) return 1;
    if (b.startedAt === null) return -1;
    return a.startedAt < b.startedAt ? 1 : -1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Fixed forever: old notes get the same ids on every device (R9). */
export const COMPOSITION_SESSION_NAMESPACE = "c2d4e6f8-0a1b-4c3d-8e5f-022022022022";

/** The id of an old note: its composition, day, rank among identical notes, and text. */
export function oldNoteId(
  compositionId: string,
  date: string,
  occurrence: number,
  text: string,
): Promise<string> {
  return deterministicUuid(
    COMPOSITION_SESSION_NAMESPACE,
    `${compositionId}|${date}|${occurrence}|${text}`,
  );
}

/** Each entry of `sessionNotes` with its id and its rank among identical (day, text) entries. */
export async function oldNoteEntries(
  composition: Pick<MusicComposition, "id" | "sessionNotes">,
): Promise<{ id: string; index: number; date: string; text: string }[]> {
  const seen = new Map<string, number>();
  return Promise.all(
    composition.sessionNotes.map((note, index) => {
      const key = `${note.date}|${note.text}`;
      const occurrence = seen.get(key) ?? 0;
      seen.set(key, occurrence + 1);
      return oldNoteId(composition.id, note.date, occurrence, note.text).then((id) => ({
        id,
        index,
        date: note.date,
        text: note.text,
      }));
    }),
  );
}

/**
 * The old 012 notes of a composition read as sessions with only a day and a note (FR-040). An
 * entry whose id is a stored session (live or deleted) was converted: it is left out (FR-041).
 */
export async function oldNotesAsSessions(
  composition: Pick<MusicComposition, "id" | "sessionNotes">,
  storedSessionIds: ReadonlySet<string>,
): Promise<CompositionSessionView[]> {
  const entries = await oldNoteEntries(composition);
  return entries
    .filter((entry) => !storedSessionIds.has(entry.id))
    .map((entry) => ({
      id: entry.id,
      compositionId: composition.id,
      date: entry.date,
      startedAt: null,
      endedAt: null,
      durationMinutes: null,
      objective: null,
      objectiveReached: null,
      stage: null,
      approach: null,
      note: entry.text,
      deletedAt: null,
      fieldsUpdatedAt: {},
      legacy: true,
    }));
}

/**
 * The sessions every 022 rule and screen reads: live stored sessions of live compositions, plus
 * their old notes. Sessions of a missing or deleted composition are hidden (spec Edge Cases).
 */
export async function liveSessionViews(
  compositions: readonly Pick<MusicComposition, "id" | "sessionNotes" | "deletedAt">[],
  stored: readonly CompositionSession[],
): Promise<CompositionSessionView[]> {
  const live = new Set(compositions.filter((row) => row.deletedAt === null).map((row) => row.id));
  const storedIds = new Set(stored.map((session) => session.id));
  const notes = await Promise.all(
    compositions
      .filter((row) => live.has(row.id) && row.sessionNotes.length > 0)
      .map((row) => oldNotesAsSessions(row, storedIds)),
  );
  return [
    ...stored.filter((session) => session.deletedAt === null && live.has(session.compositionId)),
    ...notes.flat(),
  ];
}
