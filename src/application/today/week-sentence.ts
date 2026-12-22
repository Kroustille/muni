import type { RecapDateRange, RecapDeps } from "@/application/recap/contributor-types";
import { RECAP_CONTRIBUTORS } from "@/application/recap/contributors";
import { resolvePeriodBounds } from "@/application/recap/period";
import {
  countReadingDays,
  type ReadingDaysQuery,
} from "@/application/reading-days/reading-days-query";
import { DEFAULT_RECAP_TIMEZONE, type RecapAchievement } from "@/domain/recap";

/**
 * What one part of « Ta semaine » counts. The order is the order the sentence reads in
 * (« 2 films vus, 1 livre terminé et 3 séances de sport »), and breaks ties between counts.
 */
export const WEEK_ACTIVITY_KINDS = [
  "movie",
  "episode",
  "book",
  // 026: counted apart, never from a récap line, so no book count can move.
  "readingDay",
  "workout",
  "recipe",
  "track",
  "practice",
  "composition",
  "compositionSession",
  "djSet",
  "plantCare",
  "codeProject",
] as const;

export type WeekActivityKind = (typeof WEEK_ACTIVITY_KINDS)[number];

export type WeekActivity = { kind: WeekActivityKind; count: number };

export type WeekSentence = {
  /** At most three parts, in sentence order. */
  activities: WeekActivity[];
  /** Every activity of the week, named or not. */
  total: number;
  /** « Belle semaine. » once the week holds three activities or more. */
  closing: boolean;
};

export const WEEK_SENTENCE_MAX_PARTS = 3;
export const WEEK_CLOSING_MIN_TOTAL = 3;

/** Which sentence part a récap (011) line belongs to; reading days (026) are no récap line. */
export function weekActivityKind(
  achievement: RecapAchievement,
): Exclude<WeekActivityKind, "readingDay"> {
  switch (achievement.domainId) {
    case "book":
      return "book";
    case "movie":
      // The movies contributor gives episode lines an « S1E2 » subtitle; finished titles have none.
      return achievement.subtitle ? "episode" : "movie";
    case "music_track":
      switch (achievement.musicLineKind) {
        case "composition_finished":
          return "composition";
        case "composition_session":
          return "compositionSession";
        case "dj_performed":
          return "djSet";
        case "practice_session":
        case "improvisation":
          return "practice";
        default:
          return "track";
      }
    case "recipe":
      return "recipe";
    case "fitness":
      return "workout";
    case "plants":
      return "plantCare";
    case "code":
      return "codeProject";
  }
}

/**
 * « Ta semaine » from the week's récap lines: the three busiest kinds, read in sentence order;
 * null when nothing happened (no « 0 » sentence). Never compares with another week.
 * `readingDays` is the week's « {n} jours de lecture » (026 FR-016), left out at 0.
 */
export function buildWeekSentence(
  achievements: readonly RecapAchievement[],
  readingDays: number = 0,
): WeekSentence | null {
  if (achievements.length === 0 && readingDays === 0) return null;
  const counts = new Map<WeekActivityKind, number>();
  // Projets de code (020 FR-025): « 2 projets avancés » counts projects, not days of code.
  const projects = new Set<string>();
  for (const achievement of achievements) {
    const kind = weekActivityKind(achievement);
    if (kind === "codeProject") {
      const project = achievement.sourceCodeProjectId ?? achievement.title;
      if (projects.has(project)) continue;
      projects.add(project);
    }
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  if (readingDays > 0) counts.set("readingDay", readingDays);
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const order = (kind: WeekActivityKind) => WEEK_ACTIVITY_KINDS.indexOf(kind);
  const activities = [...counts]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || order(a.kind) - order(b.kind))
    .slice(0, WEEK_SENTENCE_MAX_PARTS)
    .sort((a, b) => order(a.kind) - order(b.kind));
  return {
    activities,
    total,
    closing: total >= WEEK_CLOSING_MIN_TOTAL,
  };
}

/** The récap week holding `todayKey`: Monday to Sunday (011 boundaries, Europe/Paris). */
export function currentWeekRange(
  todayKey: string,
  timeZone: string = DEFAULT_RECAP_TIMEZONE,
): RecapDateRange {
  const { startDate, endDate } = resolvePeriodBounds({
    granularity: "week",
    anchorDate: todayKey,
    timeZone,
  });
  return { startDate, endDate, timeZone };
}

/**
 * Runs the 011 récap contributors over the current week only (no year heatmap), and counts the
 * week's reading days (026) when they are given.
 */
export async function loadWeekSentence(
  deps: RecapDeps,
  todayKey: string,
  timeZone: string = DEFAULT_RECAP_TIMEZONE,
  readingDays?: Pick<ReadingDaysQuery, "list">,
): Promise<WeekSentence | null> {
  const range = currentWeekRange(todayKey, timeZone);
  const [chunks, lines] = await Promise.all([
    Promise.all(
      RECAP_CONTRIBUTORS.map((contributor) => contributor.collectAchievements(deps, range)),
    ),
    readingDays?.list(range) ?? [],
  ]);
  return buildWeekSentence(chunks.flat(), countReadingDays(lines));
}
