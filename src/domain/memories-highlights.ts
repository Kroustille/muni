import type { Achievement } from "./achievement";
import type { Souvenir } from "./souvenir";

/** A goal whose target was reached in the period (015 US3 `completedOn`). */
export type HighlightGoal = { goalId: string; title: string; completedOn: string };

/**
 * « Moments forts » of a monthly or yearly récap (015 US6, FR-024): what the user lived and
 * reached in the period, read from 015 data. Never empty: a period without any is `undefined`.
 */
export type MemoriesHighlights = {
  /** Favourites first, then the newest; the récap keeps 10 (`HIGHLIGHTS_SOUVENIR_LIMIT`). */
  souvenirs: Souvenir[];
  /** The period's other souvenirs, left for the Fil de vie. */
  moreSouvenirs: number;
  /** Réalisations earned in the period, newest first. */
  achievements: Achievement[];
  /** Goals reached in the period, newest first. */
  goalsCompleted: HighlightGoal[];
};
