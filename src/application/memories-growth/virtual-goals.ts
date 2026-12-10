/**
 * Annual goals of 002 (reading) and 003 (watching) shown in Objectifs as read-only « virtual »
 * goals (015 research R6): a projection, never copied into the goal store, edited on their own
 * screens.
 */

export type VirtualGoalSource = "reading_goal" | "watch_goal";

export type VirtualGoal = {
  /** `reading_goal:2026` — never a uuid, so it cannot collide with a stored goal. */
  id: string;
  source: VirtualGoalSource;
  year: number;
  metric: "books" | "movies";
  periodKind: "year";
  startDate: string;
  endDate: string;
  targetKind: "domain_count";
  targetCount: number;
  /**
   * The 003 year goal counts films and finished series (as its screen and celebration line do),
   * not each episode like the `movies` metric of personal goals.
   */
  excludeEpisodes: boolean;
  /** The existing screen of this goal. */
  href: string;
};

/** A year goal as 002/003 store it. */
export type AnnualGoalRow = { year: number; targetCount: number };

const SOURCES: Record<
  VirtualGoalSource,
  Pick<VirtualGoal, "metric" | "excludeEpisodes" | "href">
> = {
  reading_goal: { metric: "books", excludeEpisodes: false, href: "/books/insights" },
  watch_goal: { metric: "movies", excludeEpisodes: true, href: "/movies/insights" },
};

export function virtualGoalId(source: VirtualGoalSource, year: number): string {
  return `${source}:${year}`;
}

export function isVirtualGoalId(id: string): boolean {
  return /^(reading_goal|watch_goal):\d{4}$/.test(id);
}

function project(source: VirtualGoalSource, row: AnnualGoalRow): VirtualGoal {
  return {
    id: virtualGoalId(source, row.year),
    source,
    year: row.year,
    metric: SOURCES[source].metric,
    periodKind: "year",
    startDate: `${row.year}-01-01`,
    endDate: `${row.year}-12-31`,
    targetKind: "domain_count",
    targetCount: row.targetCount,
    excludeEpisodes: SOURCES[source].excludeEpisodes,
    href: SOURCES[source].href,
  };
}

/** Year goals from `fromYear` on (past years live on their own screens), newest year first. */
export function virtualGoalsFrom(input: {
  readingGoals: readonly AnnualGoalRow[];
  watchGoals: readonly AnnualGoalRow[];
  fromYear: number;
}): VirtualGoal[] {
  const usable = (row: AnnualGoalRow) =>
    row.year >= input.fromYear && Number.isInteger(row.targetCount) && row.targetCount >= 1;
  const goals = [
    ...input.readingGoals.filter(usable).map((row) => project("reading_goal", row)),
    ...input.watchGoals.filter(usable).map((row) => project("watch_goal", row)),
  ];
  return goals.sort((a, b) =>
    a.year !== b.year
      ? b.year - a.year
      : a.source === b.source
        ? 0
        : a.source === "reading_goal"
          ? -1
          : 1,
  );
}
