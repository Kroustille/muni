import type { MusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import type { DjSet } from "@/domain/dj-set";
import type { LearningPiece } from "@/domain/learning-piece";
import type { MusicComposition } from "@/domain/music-composition";
import type { PracticeLogRecapRow } from "@/domain/music-practice/recap-types";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";

type Lister<T> = { list(): Promise<T[]> };

export type MusicPracticeRecapSources = {
  compositions: Lister<MusicComposition>;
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
