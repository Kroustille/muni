import { z } from "zod";

import { compareHlc } from "@/domain/clock";
import { mergeLwwWire } from "@/domain/fitness/merge-lww";
import { knownFieldStamps } from "@/domain/wire-tolerance";

import { calendarDate } from "./music-composition";
import { validateDateNotFuture } from "./music-practice-dates";

const timestamp = z.iso.datetime({ offset: true });

export const practiceKindSchema = z.enum(["structured", "improvisation"]);
export type PracticeKind = z.infer<typeof practiceKindSchema>;

export type PracticeLog = {
  id: string;
  /** Eligible for periodic recap (011 FR-006); one Musique achievement per log id. */
  practicedAt: string;
  practiceKind: PracticeKind;
  instrumentId: string | null;
  exerciseIds: string[];
  learningPieceId: string | null;
  durationMinutes: number | null;
  notes: string | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

/** The day's notes, shared by its exercises. */
export const PRACTICE_LOG_NOTES_MAX = 2000;

const logShape = {
  id: z.uuid(),
  practicedAt: calendarDate,
  practiceKind: practiceKindSchema.default("structured"),
  instrumentId: z.uuid().nullable(),
  exerciseIds: z.array(z.uuid()),
  learningPieceId: z.uuid().nullable(),
  durationMinutes: z.number().int().min(0).nullable(),
  notes: z.string().max(PRACTICE_LOG_NOTES_MAX).nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
};

export const practiceLogSchema = z.strictObject(logShape);

/** The pull-path reader: a top-level key from a later server is dropped (022 R17). */
const pulledLogSchema = z.object(logShape);
const LOG_FIELDS: ReadonlySet<string> = new Set(Object.keys(logShape));
/** Per-exercise stamps (`exerciseStampKey`) sit beside the field stamps. */
const EXERCISE_STAMP_PREFIX = "exercise:";

const SNAKE: Partial<Record<keyof PracticeLog, string>> = {
  practicedAt: "practiced_at",
  practiceKind: "practice_kind",
  instrumentId: "instrument_id",
  exerciseIds: "exercise_ids",
  learningPieceId: "learning_piece_id",
  durationMinutes: "duration_minutes",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
};

const snakeOf = (field: string): string => SNAKE[field as keyof PracticeLog] ?? field;
const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));
const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export const practiceLogWireSchema = z.strictObject({
  id: logShape.id,
  practiced_at: logShape.practicedAt,
  practice_kind: logShape.practiceKind,
  instrument_id: logShape.instrumentId,
  exercise_ids: logShape.exerciseIds,
  learning_piece_id: logShape.learningPieceId,
  duration_minutes: logShape.durationMinutes,
  notes: logShape.notes,
  deleted_at: logShape.deletedAt,
  fields_updated_at: logShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
});

export type PracticeLogWire = z.infer<typeof practiceLogWireSchema>;

export function practiceLogToWire(
  log: PracticeLog,
  serverUpdatedAt: string | null = null,
): PracticeLogWire {
  const { fieldsUpdatedAt, ...rest } = log;
  return {
    ...(mapKeys(rest, snakeOf) as Omit<PracticeLogWire, "fields_updated_at" | "server_updated_at">),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

/**
 * The stamps a log keeps on read: its known fields, and the per-exercise stamps beside them
 * (`exerciseStampKey`), which are not fields. A field a later version adds is dropped (022 R17).
 */
function knownLogStamps(stamps: Record<string, string>): Record<string, string> {
  const perExercise = Object.entries(stamps).filter(([key]) =>
    key.startsWith(EXERCISE_STAMP_PREFIX),
  );
  return { ...knownFieldStamps(stamps, LOG_FIELDS), ...Object.fromEntries(perExercise) };
}

/** Reads a wire row; unknown keys and their stamps are dropped (022 R17). */
export function wireToPracticeLog(wire: PracticeLogWire): PracticeLog {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledLogSchema.parse({
    ...mapKeys(rest, camelOf),
    fieldsUpdatedAt: knownLogStamps(mapKeys(fields_updated_at, camelOf)),
  }) as PracticeLog;
}

const MERGED_FIELDS = [
  "practiced_at",
  "practice_kind",
  "instrument_id",
  "exercise_ids",
  "learning_piece_id",
  "duration_minutes",
  "notes",
  "deleted_at",
] as const satisfies readonly (keyof PracticeLogWire)[];

/**
 * Stamp of the last tap or undo of one exercise on a log, kept in `fieldsUpdatedAt` beside the
 * field stamps (« Pratiqué aujourd'hui »). Two devices that each add an exercise to the same day
 * log then keep both, and a later undo still removes one: each exercise is last-writer-wins on its
 * own instead of the whole array.
 */
export function exerciseStampKey(exerciseId: string): string {
  return `${EXERCISE_STAMP_PREFIX}${exerciseId}`;
}

/**
 * When `side` last tapped or undid the exercise; undefined when it never did (its array may simply
 * not know the exercise yet), so the side that did wins. Untouched on both sides (logs written
 * before per-exercise stamps), the whole-array winner decides.
 */
function exerciseStamp(side: PracticeLogWire, exerciseId: string): string | undefined {
  return side.fields_updated_at[exerciseStampKey(exerciseId)];
}

function mergeExerciseIds(
  local: PracticeLogWire,
  remote: PracticeLogWire,
  lastWriter: string[],
): string[] {
  const candidates = [...new Set([...lastWriter, ...local.exercise_ids, ...remote.exercise_ids])];
  return candidates.filter((exerciseId) => {
    const [mine, theirs] = [exerciseStamp(local, exerciseId), exerciseStamp(remote, exerciseId)];
    if (mine === undefined && theirs === undefined) return lastWriter.includes(exerciseId);
    const localWins = theirs === undefined || (mine !== undefined && compareHlc(mine, theirs) >= 0);
    return (localWins ? local : remote).exercise_ids.includes(exerciseId);
  });
}

export function mergePracticeLog(local: PracticeLogWire, remote: PracticeLogWire): PracticeLogWire {
  const merged = mergeLwwWire(local, remote, MERGED_FIELDS);
  return { ...merged, exercise_ids: mergeExerciseIds(local, remote, merged.exercise_ids) };
}

export function validatePracticeLog(log: PracticeLog, today?: string): string | null {
  if (today !== undefined) {
    const future = validateDateNotFuture(log.practicedAt, today);
    if (future !== null) return future;
  }
  return null;
}
