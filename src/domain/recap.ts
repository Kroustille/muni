import type { IdeasRecap } from "./ideas/ideas-recap";
import type { MemoriesHighlights } from "./memories-highlights";
import type { CompositionStage } from "./music-practice/composition-stage";

export const RECAP_DOMAIN_IDS = [
  "book",
  "movie",
  "music_track",
  "recipe",
  "fitness",
  "plants",
  "code",
] as const;

export type RecapDomainId = (typeof RECAP_DOMAIN_IDS)[number];

export type RecapPeriodGranularity = "week" | "month" | "day" | "year";

export type RecapPeriod = {
  granularity: RecapPeriodGranularity;
  anchorDate: string;
  timeZone: string;
};

export type RecapPeriodResolved = RecapPeriod & {
  startDate: string;
  endDate: string;
  labelFr: string;
};

export type RecapMusicLineKind =
  | "listened"
  | "composition_finished"
  | "dj_performed"
  | "practice_session"
  | "improvisation"
  | "composition_session";

export type RecapAchievement = {
  domainId: RecapDomainId;
  occurredOn: string;
  sortInstant: string;
  title: string;
  subtitle?: string;
  /** i18n message key for the subtitle, translated by the UI (takes precedence over `subtitle`). */
  subtitleKey?: string;
  musicLineKind?: RecapMusicLineKind;
  sourceItemId?: string;
  sourceWorkoutId?: string;
  sourceCompositionId?: string;
  sourceDjSetId?: string;
  sourcePracticeLogId?: string;
  /** 022: a composition session (or an old note shown as one). */
  sourceCompositionSessionId?: string;
  /** 022: what the line's subtitle adds after « Séance de composition ». */
  compositionSession?: { stage: CompositionStage | null; durationMinutes: number | null };
  sourcePlantCareEventId?: string;
  sourceVegetableMilestoneId?: string;
  /** Projets de code (020): the progress row and its project. */
  sourceCodeProgressId?: string;
  sourceCodeProjectId?: string;
  /** 024: the project ideas realized on that day of code (absent when none). */
  codeIdeasRealized?: number;
  /** 027: those ideas, each a line of its own in the Fil de vie. */
  codeIdeas?: readonly { id: string; title: string }[];
  /** 027: present when nobody recorded the day: only its ideas hold it. */
  codeDayRecorded?: false;
  deepLinkHref?: string;
};

export type RecapSection = {
  domainId: RecapDomainId;
  labelFr: string;
  count: number;
  achievements: RecapAchievement[];
  visible: boolean;
};

export type RecapActivityDay = {
  calendarDate: string;
  domainsPresent: RecapDomainId[];
  eventCount: number;
  isActive: boolean;
};

/** Trailing heatmap window ending today (OD-011-1 / OD-011-11). */
export type RecapActivityViewportWindow = "365" | "84";

export type RecapSnapshot = {
  period: RecapPeriodResolved;
  sections: RecapSection[];
  totalCount: number;
  activityDays: RecapActivityDay[];
  /** 021 US5: ideas noted and realised in the period, outside the domain events; null when none. */
  ideas: IdeasRecap | null;
  /** 015 US6 « Moments forts » of a month or a year; undefined otherwise or when empty. */
  highlights?: MemoriesHighlights;
  /** 022 US6: the « Composition » summary; undefined when the period has nothing of it. */
  composition?: CompositionRecapSummary;
  /** True when the period has no domain events, ideas, Moments forts or composition summary. */
  empty: boolean;
};

/** 022 FR-076: sessions and time, time per stage, finished and released compositions. */
export type CompositionRecapSummary = {
  /** The period's session lines. */
  sessions: number;
  /** The sum of known durations. */
  totalMinutes: number;
  /** Stage order, « Sans étape » (null) last, zeros left out. */
  minutesByStage: { stage: CompositionStage | null; minutes: number }[];
  finished: { id: string; title: string; finishedOn: string }[];
  released: { id: string; title: string; releasedOn: string }[];
};

export const DEFAULT_RECAP_TIMEZONE = "Europe/Paris";

export const RECAP_SECTION_LABEL_FR: Record<RecapDomainId, string> = {
  book: "Livres",
  movie: "Films & séries",
  music_track: "Musique",
  recipe: "Recettes",
  fitness: "Entraînement",
  plants: "Plantes",
  code: "Code",
};

export function compareAchievements(a: RecapAchievement, b: RecapAchievement): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1;
  return a.title.localeCompare(b.title, "fr");
}

/** Stable identity of a recap line (React key): source ids plus what tells same-day lines apart. */
export function recapAchievementKey(achievement: RecapAchievement): string {
  return [
    achievement.domainId,
    achievement.occurredOn,
    achievement.sourceItemId,
    achievement.sourceWorkoutId,
    achievement.sourceCompositionId,
    achievement.sourceDjSetId,
    achievement.sourcePracticeLogId,
    achievement.sourceCompositionSessionId,
    achievement.sourcePlantCareEventId,
    achievement.sourceVegetableMilestoneId,
    achievement.sourceCodeProgressId,
    achievement.musicLineKind,
    achievement.subtitleKey,
    achievement.subtitle,
    achievement.title,
  ]
    .filter(Boolean)
    .join(":");
}

export function orderDomainsPresent(domains: Iterable<RecapDomainId>): RecapDomainId[] {
  const set = new Set(domains);
  return RECAP_DOMAIN_IDS.filter((id) => set.has(id));
}
