import type {
  MusicPracticeLogRepository,
  Unsubscribe,
} from "@/application/ports/music-practice-log-repository";
import type { MusicPracticeLearningPieceRepository } from "@/application/ports/music-practice-learning-piece-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  exerciseStampKey,
  practiceLogSchema,
  validatePracticeLog,
  type PracticeLog,
} from "@/domain/practice-log";
import { learningPieceSchema, type LearningPiece } from "@/domain/learning-piece";
import { localCalendarDate, validateDateNotFuture } from "@/domain/music-practice-dates";
import {
  dayLogId,
  exerciseNoteIn,
  findDaySessionLog,
  isEmptySessionLog,
  logsWithExerciseOn,
  withExerciseNote,
  withoutExerciseNote,
} from "@/domain/music-practice/exercise-practice";
import { createMusicPracticeHlc } from "./hlc";

export type PracticeLogUseCasesDeps = {
  logs: MusicPracticeLogRepository;
  learningPieces: MusicPracticeLearningPieceRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type MarkDoneTodayInput = {
  exerciseIds: string[];
  instrumentId?: string | null;
  learningPieceId?: string | null;
  durationMinutes?: number | null;
  notes?: string | null;
};

export type MarkExercisePractisedInput = {
  exerciseId: string;
  /** Prefixes the note's line in the shared log notes (« <title> : <note> »). */
  exerciseTitle: string;
  /** The instrument the tap records (see `resolveTapInstrument`): it picks the day's log. */
  instrumentId: string | null;
  /** Calendar day, default today; never in the future. */
  date?: string;
  /** Optional « + note »: sets this exercise's note in that day's log. */
  note?: string;
};

export type MarkExercisePractisedResult =
  | { kind: "recorded"; log: PracticeLog }
  /** Already practised that day on that instrument: only the note changed. */
  | { kind: "noted"; log: PracticeLog }
  /** Already practised that day on that instrument: nothing written, the day counts once. */
  | { kind: "already"; log: PracticeLog };

export type UnmarkExercisePractisedInput = {
  exerciseId: string;
  exerciseTitle: string;
  date?: string;
  /** Only that instrument's log (null = no instrument); every instrument of the day when omitted. */
  instrumentId?: string | null;
};

export type PracticeLogUseCases = {
  listLogs(): Promise<PracticeLog[]>;
  getLog(id: string): Promise<PracticeLog | undefined>;
  upsertLog(log: PracticeLog): Promise<PracticeLog>;
  deleteLog(id: string): Promise<PracticeLog>;
  markDoneToday(input: MarkDoneTodayInput): Promise<PracticeLog>;
  /**
   * « Pratiqué aujourd'hui » (one tap): adds the exercise to the day's log for that instrument,
   * creating it when there is none (see `domain/music-practice/exercise-practice`).
   */
  markExercisePractised(input: MarkExercisePractisedInput): Promise<MarkExercisePractisedResult>;
  /**
   * Undo: takes the exercise (and its note line) out of that day's log(s) and deletes a log it
   * leaves holding nothing else (no other exercise, piece, duration or note).
   */
  unmarkExercisePractised(input: UnmarkExercisePractisedInput): Promise<PracticeLog[]>;
  restoreLog(id: string): Promise<PracticeLog>;
  /** Calls `listener` after each change of the device's logs, a pull from another device included. */
  subscribeLogs(listener: () => void): Unsubscribe;
};

export function createPracticeLogUseCases(deps: PracticeLogUseCasesDeps): PracticeLogUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);

  /** On the piece as it is now: a title saved by the same tap stays (028). */
  async function touchLearningPiece(log: PracticeLog): Promise<void> {
    if (log.learningPieceId === null) return;
    const practisedSince = ({ deletedAt, lastPracticedAt }: LearningPiece) =>
      deletedAt !== null || (lastPracticedAt !== null && lastPracticedAt >= log.practicedAt);
    const piece = await deps.learningPieces.get(log.learningPieceId);
    if (piece === undefined || practisedSince(piece)) return;
    const stamp = await hlc.nextFieldStamp();
    await deps.learningPieces.update(piece.id, (current) =>
      practisedSince(current)
        ? null
        : (learningPieceSchema.parse({
            ...current,
            lastPracticedAt: log.practicedAt,
            fieldsUpdatedAt: { ...current.fieldsUpdatedAt, lastPracticedAt: stamp },
          }) as LearningPiece),
    );
  }

  return {
    listLogs: () => deps.logs.list(),
    getLog: (id) => deps.logs.get(id),

    async markDoneToday(input) {
      const stamp = await hlc.nextFieldStamp();
      const today = localCalendarDate(deps.now());
      const log = practiceLogSchema.parse({
        id: deps.idGenerator.newId(),
        practicedAt: today,
        practiceKind: "structured",
        instrumentId: input.instrumentId ?? null,
        exerciseIds: input.exerciseIds,
        learningPieceId: input.learningPieceId ?? null,
        durationMinutes: input.durationMinutes ?? null,
        notes: input.notes ?? null,
        deletedAt: null,
        fieldsUpdatedAt: {
          practicedAt: stamp,
          exerciseIds: stamp,
          instrumentId: stamp,
          learningPieceId: stamp,
        },
      }) as PracticeLog;
      const err = validatePracticeLog(log, today);
      if (err !== null) throw new Error(err);
      const saved = await deps.logs.upsert(log);
      await touchLearningPiece(saved);
      return saved;
    },

    async markExercisePractised(input) {
      const today = localCalendarDate(deps.now());
      const date = input.date ?? today;
      const future = validateDateNotFuture(date, today);
      if (future !== null) throw new Error(future);
      const note = input.note?.trim() ?? "";
      const logs = await deps.logs.list();
      const existing = logsWithExerciseOn(logs, input.exerciseId, date, input.instrumentId)[0];
      if (existing !== undefined) {
        if (note === "" || exerciseNoteIn(existing.notes, input.exerciseTitle) === note) {
          return { kind: "already", log: existing };
        }
        const stamp = await hlc.nextFieldStamp();
        const noted = practiceLogSchema.parse({
          ...existing,
          notes: withExerciseNote(existing.notes, input.exerciseTitle, note),
          fieldsUpdatedAt: { ...existing.fieldsUpdatedAt, notes: stamp },
        }) as PracticeLog;
        return { kind: "noted", log: await deps.logs.upsert(noted) };
      }

      const stamp = await hlc.nextFieldStamp();
      const session = findDaySessionLog(logs, date, input.instrumentId);
      if (session !== undefined) {
        const joined = practiceLogSchema.parse({
          ...session,
          exerciseIds: [...session.exerciseIds, input.exerciseId],
          ...(note === ""
            ? {}
            : { notes: withExerciseNote(session.notes, input.exerciseTitle, note) }),
          fieldsUpdatedAt: {
            ...session.fieldsUpdatedAt,
            exerciseIds: stamp,
            [exerciseStampKey(input.exerciseId)]: stamp,
            ...(note === "" ? {} : { notes: stamp }),
          },
        }) as PracticeLog;
        return { kind: "recorded", log: await deps.logs.upsert(joined) };
      }

      // Same id on every device for that day and instrument; an undone one comes back to life.
      const id = await dayLogId(date, input.instrumentId);
      const tombstone = await deps.logs.get(id);
      const created = practiceLogSchema.parse({
        id,
        practicedAt: date,
        practiceKind: "structured",
        instrumentId: input.instrumentId,
        exerciseIds: [input.exerciseId],
        learningPieceId: null,
        durationMinutes: null,
        notes: note === "" ? null : withExerciseNote(null, input.exerciseTitle, note),
        deletedAt: null,
        fieldsUpdatedAt: {
          ...tombstone?.fieldsUpdatedAt,
          practicedAt: stamp,
          practiceKind: stamp,
          instrumentId: stamp,
          exerciseIds: stamp,
          learningPieceId: stamp,
          // No note: leave the field unstamped, so another device's note on this day survives.
          ...(note === "" ? {} : { notes: stamp }),
          deletedAt: stamp,
          [exerciseStampKey(input.exerciseId)]: stamp,
        },
      }) as PracticeLog;
      const err = validatePracticeLog(created, today);
      if (err !== null) throw new Error(err);
      return { kind: "recorded", log: await deps.logs.upsert(created) };
    },

    async unmarkExercisePractised(input) {
      const date = input.date ?? localCalendarDate(deps.now());
      const touched = logsWithExerciseOn(
        await deps.logs.list(),
        input.exerciseId,
        date,
        input.instrumentId,
      );
      const saved: PracticeLog[] = [];
      for (const log of touched) {
        const stamp = await hlc.nextFieldStamp();
        const notes = withoutExerciseNote(log.notes, input.exerciseTitle);
        const remaining: PracticeLog = {
          ...log,
          exerciseIds: log.exerciseIds.filter((id) => id !== input.exerciseId),
          notes,
          fieldsUpdatedAt: {
            ...log.fieldsUpdatedAt,
            exerciseIds: stamp,
            [exerciseStampKey(input.exerciseId)]: stamp,
            ...(notes === log.notes ? {} : { notes: stamp }),
          },
        };
        const next = isEmptySessionLog(remaining)
          ? {
              ...remaining,
              deletedAt: new Date(deps.now()).toISOString(),
              fieldsUpdatedAt: { ...remaining.fieldsUpdatedAt, deletedAt: stamp },
            }
          : remaining;
        saved.push(await deps.logs.upsert(practiceLogSchema.parse(next) as PracticeLog));
      }
      return saved;
    },

    async upsertLog(log) {
      const err = validatePracticeLog(log, localCalendarDate(deps.now()));
      if (err !== null) throw new Error(err);
      const stamp = await hlc.nextFieldStamp();
      const saved = await deps.logs.upsert(
        practiceLogSchema.parse({
          ...log,
          fieldsUpdatedAt: { ...log.fieldsUpdatedAt, practicedAt: stamp },
        }) as PracticeLog,
      );
      await touchLearningPiece(saved);
      return saved;
    },

    async deleteLog(id) {
      const current = await deps.logs.get(id);
      if (current === undefined) throw new Error("log not found");
      const stamp = await hlc.nextFieldStamp();
      return deps.logs.upsert(
        practiceLogSchema.parse({
          ...current,
          deletedAt: new Date(deps.now()).toISOString(),
          fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
        }) as PracticeLog,
      );
    },

    subscribeLogs: (listener) => deps.logs.subscribe(listener),

    async restoreLog(id) {
      const current = await deps.logs.get(id);
      if (current === undefined) throw new Error("log not found");
      const stamp = await hlc.nextFieldStamp();
      const restored = practiceLogSchema.parse({
        ...current,
        deletedAt: null,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      }) as PracticeLog;
      const err = validatePracticeLog(restored, localCalendarDate(deps.now()));
      if (err !== null) throw new Error(err);
      return deps.logs.upsert(restored);
    },
  };
}
