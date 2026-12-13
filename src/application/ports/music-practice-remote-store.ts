import type { MusicCompositionWire } from "@/domain/music-composition";
import type { DjSetWire } from "@/domain/dj-set";
import type { PracticeInstrumentWire } from "@/domain/practice-instrument";
import type { PracticeExerciseWire } from "@/domain/practice-exercise";
import type { PracticePlanWire } from "@/domain/practice-plan";
import type { PracticeLogWire } from "@/domain/practice-log";
import type { LearningPieceWire } from "@/domain/learning-piece";
import type { CompositionSessionWire } from "@/domain/music-practice/composition-session";

export type MusicPracticeSyncPayload = {
  compositions: MusicCompositionWire[];
  djSets: DjSetWire[];
  instruments: PracticeInstrumentWire[];
  exercises: PracticeExerciseWire[];
  plans: PracticePlanWire[];
  logs: PracticeLogWire[];
  learningPieces: LearningPieceWire[];
  /** 022 release 2: the eighth table. A pre-022 server answers without it (read as empty). */
  compositionSessions: CompositionSessionWire[];
};

/** A row as the server stored it, with the server time the pull cursor is made of. */
export type ServerStamped<T> = T & { serverUpdatedAt: string };

export type MusicPracticePullResult = MusicPracticeSyncPayload & {
  cursor: string;
  /**
   * 022 release 1 (per-table paging): a table filled its page, so another pull from `cursor`
   * brings more. Absent from a pre-022 server, which reads as false.
   */
  hasMore?: boolean;
};

export type MusicPracticeRemoteStore = {
  push(body: MusicPracticeSyncPayload): Promise<MusicPracticePullResult>;
  pull(since: string | null, limit: number): Promise<MusicPracticePullResult>;
};
