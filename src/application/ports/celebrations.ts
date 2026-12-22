/**
 * Ports of the discreet celebrations (016 US8, research R14).
 */

export type Unsubscribe = () => void;

/**
 * Celebration keys already shown (or queued) in this browser session, so a reload or a second
 * « Lu » on the same book never replays one. Session-scoped: never synced, never persisted
 * beyond the tab.
 */
export interface CelebrationSeenStore {
  has(key: string): boolean;
  add(key: string): void;
  delete(key: string): void;
}

/** Wall clock and timers of the celebration queue (fake in unit tests). */
export interface CelebrationClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/**
 * 015 Objectifs (US3) progress: a goal whose target was just reached. `origin` tells a local,
 * single-item action apart from a sync pull or a bulk action, which never celebrate.
 */
export type GoalReached = {
  goalId: string;
  /** Period of the goal (« 2026 », « 2026-12 »…), so a later period celebrates again. */
  periodKey: string;
  /** The goal as the user reads it, e.g. « 20 livres en 2026 ». */
  title: string;
  origin: "local" | "sync" | "bulk";
};

/** « Annuler » left this goal below its target again: it was never reached (028 FR-018). */
export type GoalUndone = Pick<GoalReached, "goalId" | "periodKey">;

/** Emits goal-reached events from 015 goal progress (`createGoalReachedEvents`). */
export interface GoalProgressEvents {
  onGoalReached(listener: (event: GoalReached) => void): Unsubscribe;
  onGoalUndone(listener: (event: GoalUndone) => void): Unsubscribe;
}
