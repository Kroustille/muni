import type { MusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import type { DjSet } from "@/domain/dj-set";
import type { LearningPiece } from "@/domain/learning-piece";
import type { MusicComposition } from "@/domain/music-composition";
import {
  isRunningSession,
  liveSessionViews,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import type {
  CompositionSessionRecapRow,
  PracticeLogRecapRow,
} from "@/domain/music-practice/recap-types";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";

type Lister<T> = { list(): Promise<T[]> };

export type MusicPracticeRecapSources = {
  compositions: Lister<MusicComposition>;
  /** 022: the composition sessions store. */
  compositionSessions?: { listAll(): Promise<CompositionSession[]> };
  djSets: Lister<DjSet>;
  logs: Lister<PracticeLog>;
  exercises: Lister<PracticeExercise>;
  instruments: Lister<PracticeInstrument>;
  learningPieces: Lister<LearningPiece>;
};

/**
 * Récap (011) rows from the device's music practice: each log carries its exercises' titles, its
 * instrument and its piece, so a guitar session and a piano session of the same day read as two
 * distinct lines (« Arpèges · Piano ») instead of two « Pratique ».
 */
export function createMusicPracticeRecapQuery(
  sources: MusicPracticeRecapSources,
): MusicPracticeRecapRepository {
  return {
    listCompositions: () => sources.compositions.list(),
    async listCompositionSessions() {
      if (sources.compositionSessions === undefined) return [];
      const [compositions, sessions] = await Promise.all([
        sources.compositions.list(),
        sources.compositionSessions.listAll(),
      ]);
      return compositionSessionRecapRows(compositions, sessions);
    },
    listDjSets: () => sources.djSets.list(),
    async listPracticeLogs(): Promise<PracticeLogRecapRow[]> {
      const [logs, exercises, instruments, pieces] = await Promise.all([
        sources.logs.list(),
        sources.exercises.list(),
        sources.instruments.list(),
        sources.learningPieces.list(),
      ]);
      const exerciseTitle = new Map(exercises.map((row) => [row.id, row.title]));
      const instrumentName = new Map(instruments.map((row) => [row.id, row.name]));
      const pieceTitle = new Map(pieces.map((row) => [row.id, row.title]));
      return logs.map((log) => ({
        id: log.id,
        practicedAt: log.practicedAt,
        practiceKind: log.practiceKind,
        deletedAt: log.deletedAt,
        exerciseTitles: log.exerciseIds
          .map((id) => exerciseTitle.get(id))
          .filter((title): title is string => title !== undefined),
        instrumentName:
          log.instrumentId === null ? null : (instrumentName.get(log.instrumentId) ?? null),
        learningPieceTitle:
          log.learningPieceId === null ? null : (pieceTitle.get(log.learningPieceId) ?? null),
      }));
    },
  };
}

/**
 * 022 FR-075: every live, ended session of a live composition and every old note shown as one,
 * titled with its composition. A running session counts once it ends.
 */
export async function compositionSessionRecapRows(
  compositions: readonly MusicComposition[],
  sessions: readonly CompositionSession[],
): Promise<CompositionSessionRecapRow[]> {
  const titles = new Map(compositions.map((row) => [row.id, row.title]));
  const views = await liveSessionViews(compositions, sessions);
  return views
    .filter((session) => !isRunningSession(session))
    .map((session) => ({
      id: session.id,
      compositionId: session.compositionId,
      compositionTitle: titles.get(session.compositionId) ?? "",
      date: session.date,
      startedAt: session.startedAt,
      durationMinutes: session.durationMinutes,
      stage: session.stage,
    }));
}
