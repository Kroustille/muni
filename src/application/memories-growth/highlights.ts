import type {
  AchievementStore,
  SouvenirStore,
} from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import type { HighlightGoal, MemoriesHighlights } from "@/domain/memories-highlights";
import type { RecapPeriodGranularity } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";

/**
 * « Moments forts » (015 US6, contract achievements-and-resurfacing § Moments forts): the
 * souvenirs, réalisations and reached goals of a month or a year, for the récap. Read-only and
 * local; 011 renders it.
 */

/** Souvenirs shown in the récap's section; the others wait in the Fil de vie. */
export const HIGHLIGHTS_SOUVENIR_LIMIT = 10;

type Range = { startDate: string; endDate: string };

export type HighlightsPeriod = Range & { granularity: RecapPeriodGranularity };

/** Port injected into the récap snapshot deps (`RecapDeps.highlights`). */
export type MemoriesHighlightsQuery = {
  /** Undefined for a day or a week (month and year only, research R12), or when empty. */
  forPeriod(period: HighlightsPeriod): Promise<MemoriesHighlights | undefined>;
};

export type MemoriesHighlightsDeps = {
  souvenirs: Pick<SouvenirStore, "list">;
  achievements: Pick<AchievementStore, "list">;
  /** Goals reached in a range (015 US3 `GoalUseCases.listCompleted`); none without it. */
  completedGoals?: (range: Range) => Promise<HighlightGoal[]>;
};

const inRange = (day: string, { startDate, endDate }: Range) => day >= startDate && day <= endDate;

const newestFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

function compareSouvenirs(a: Souvenir, b: Souvenir): number {
  if (a.favourite !== b.favourite) return a.favourite ? -1 : 1;
  return newestFirst(a.occurredOn, b.occurredOn) || newestFirst(a.createdAt, b.createdAt);
}

function compareAchievements(a: Achievement, b: Achievement): number {
  return newestFirst(a.earnedOn, b.earnedOn) || newestFirst(a.createdAt, b.createdAt);
}

/**
 * The period's Moments forts, or undefined when it holds none (the section stays hidden). Every
 * souvenir, unless `souvenirLimit` keeps the first ones and counts the others.
 */
export function selectHighlights(
  input: Range & {
    souvenirs: readonly Souvenir[];
    achievements: readonly Achievement[];
    goalsCompleted: readonly HighlightGoal[];
    souvenirLimit?: number;
  },
): MemoriesHighlights | undefined {
  const souvenirs = input.souvenirs
    .filter((row) => row.deletedAt === null && inRange(row.occurredOn, input))
    .sort(compareSouvenirs);
  const achievements = input.achievements
    .filter((row) => row.deletedAt === null && inRange(row.earnedOn, input))
    .sort(compareAchievements);
  const goalsCompleted = input.goalsCompleted
    .filter((row) => inRange(row.completedOn, input))
    .sort((a, b) => newestFirst(a.completedOn, b.completedOn));
  if (souvenirs.length + achievements.length + goalsCompleted.length === 0) return undefined;
  const shown = souvenirs.slice(0, input.souvenirLimit);
  return {
    souvenirs: shown,
    moreSouvenirs: souvenirs.length - shown.length,
    achievements,
    goalsCompleted,
  };
}

export function createMemoriesHighlightsQuery(
  deps: MemoriesHighlightsDeps,
): MemoriesHighlightsQuery {
  return {
    async forPeriod(period) {
      if (period.granularity !== "month" && period.granularity !== "year") return undefined;
      const range = { startDate: period.startDate, endDate: period.endDate };
      const [souvenirs, achievements, goalsCompleted] = await Promise.all([
        deps.souvenirs.list(),
        deps.achievements.list(),
        // Goal progress reads every domain: the souvenirs still show if it fails.
        deps.completedGoals ? deps.completedGoals(range).catch(() => []) : Promise.resolve([]),
      ]);
      return selectHighlights({
        ...range,
        souvenirs,
        achievements,
        goalsCompleted,
        souvenirLimit: HIGHLIGHTS_SOUVENIR_LIMIT,
      });
    },
  };
}

/** « Voir cette période dans le fil de vie »: its last month (the Fil de vie stops at today). */
export function highlightsTimelineHref({ endDate }: Range): string {
  return `/souvenirs?month=${endDate.slice(0, 7)}`;
}
