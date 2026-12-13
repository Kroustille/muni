import type {
  CompositionSessionRecapRow,
  DjSetRecapRow,
  MusicCompositionRecapRow,
  PracticeLogRecapRow,
} from "@/domain/music-practice/recap-types";

export type MusicPracticeRecapRepository = {
  listCompositions(): Promise<MusicCompositionRecapRow[]>;
  listDjSets(): Promise<DjSetRecapRow[]>;
  listPracticeLogs(): Promise<PracticeLogRecapRow[]>;
  /** 022: ended sessions and old notes of live compositions (already filtered). */
  listCompositionSessions?(): Promise<CompositionSessionRecapRow[]>;
};

export const emptyMusicPracticeRecapRepository: MusicPracticeRecapRepository = {
  async listCompositions() {
    return [];
  },
  async listDjSets() {
    return [];
  },
  async listPracticeLogs() {
    return [];
  },
  async listCompositionSessions() {
    return [];
  },
};
