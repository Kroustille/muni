import type { CompositionStage } from "./composition-stage";

export type MusicCompositionRecapRow = {
  id: string;
  title: string;
  status: "idea" | "in_progress" | "paused" | "finished" | "archived";
  finishedAt: string | null;
  deletedAt: string | null;
  /** 022: « Sorti » on this day (counts from that day, FR-007a). */
  releasedOn?: string | null;
};

/** 022 FR-075: an ended session, or an old note shown as one, of a live composition. */
export type CompositionSessionRecapRow = {
  id: string;
  compositionId: string;
  compositionTitle: string;
  date: string;
  startedAt: string | null;
  durationMinutes: number | null;
  stage: CompositionStage | null;
};

export type DjSetRecapRow = {
  id: string;
  title: string;
  status: "planned" | "performed" | "cancelled";
  performedAt: string | null;
  deletedAt: string | null;
};

export type PracticeLogRecapRow = {
  id: string;
  practicedAt: string;
  practiceKind: "structured" | "improvisation";
  deletedAt: string | null;
  instrumentName?: string | null;
  exerciseTitles?: string[];
  learningPieceTitle?: string | null;
};
