/**
 * A discreet celebration (016 FR-045, research R14): what happened, never how to phrase it.
 * Copy lives in the UI (i18n); the application only says which moment to celebrate.
 */

export type CelebrationKind =
  | "book_read"
  | "film_watched"
  | "series_finished"
  /** 021 US4: an idea marked réalisée (no second line). */
  | "idea_realized"
  | "goal_reached"
  /** A réalisation (015 US5) newly earned on this device. */
  | "achievement_earned"
  /** 022 FR-081: a composition finished, or a track released, by a local single action. */
  | "composition_finished"
  | "composition_released";

/** Optional second line: the year count, or the year goal just reached (002/003 year goals). */
export type CelebrationLine =
  | { kind: "year_count"; domain: "book" | "film" | "series"; count: number }
  | { kind: "year_goal_reached"; domain: "book" | "movie"; target: number; year: number };

export type CelebrationTarget =
  | { kind: "item"; id: string }
  | { kind: "goal"; id: string }
  | { kind: "achievement"; id: string }
  | { kind: "composition"; id: string };

export type Celebration = {
  /** Session dedupe key: one celebration per item (or goal period) per browser session. */
  key: string;
  kind: CelebrationKind;
  /** Item title, or the goal as the user reads it. */
  title: string;
  /** What a tap on the toast opens. */
  target: CelebrationTarget;
  line: CelebrationLine | null;
  /**
   * 024 FR-022: a project idea's « Idée réalisée » gives way to a réalisation its write earns
   * (« 10 jours de code »): it waits a short hold, and a réalisation queued meanwhile replaces it.
   */
  yieldToAchievement?: boolean;
};
