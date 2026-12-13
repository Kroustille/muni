import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbMusicPracticeCompositionRepository } from "../adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeCompositionSessionRepository } from "../adapters/indexeddb/music-practice-composition-session-repository";
import { createIndexedDbMusicPracticeDjSetRepository } from "../adapters/indexeddb/music-practice-dj-set-repository";
import { createIndexedDbMusicPracticeExerciseRepository } from "../adapters/indexeddb/music-practice-exercise-repository";
import { createIndexedDbMusicPracticeInstrumentRepository } from "../adapters/indexeddb/music-practice-instrument-repository";
import { createIndexedDbMusicPracticeLearningPieceRepository } from "../adapters/indexeddb/music-practice-learning-piece-repository";
import { createIndexedDbMusicPracticeLogRepository } from "../adapters/indexeddb/music-practice-log-repository";
import { createMusicPracticeRecapQuery } from "../application/music-practice/practice-recap-query";
import type { MusicPracticeRecapRepository } from "../application/ports/music-practice-recap-repository";

/**
 * Practice logs, composition sessions (022), finished compositions and performed sets read from IndexedDB, so Récap, Fil de
 * vie, Réalisations, Objectifs and « Ta semaine » count « Pratique musicale » the same way, offline.
 * Each log is named by its exercises, instrument and piece.
 */
export function createClientMusicPracticeRecap(db: MuniDb): MusicPracticeRecapRepository {
  return createMusicPracticeRecapQuery({
    compositions: createIndexedDbMusicPracticeCompositionRepository(db),
    compositionSessions: createIndexedDbMusicPracticeCompositionSessionRepository(db),
    djSets: createIndexedDbMusicPracticeDjSetRepository(db),
    logs: createIndexedDbMusicPracticeLogRepository(db),
    exercises: createIndexedDbMusicPracticeExerciseRepository(db),
    instruments: createIndexedDbMusicPracticeInstrumentRepository(db),
    learningPieces: createIndexedDbMusicPracticeLearningPieceRepository(db),
  });
}
