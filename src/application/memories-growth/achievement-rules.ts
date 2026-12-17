import {
  fieldStampToEpochMs,
  fieldStampToLocalDateKey,
  toLocalDateKey,
} from "@/application/shared/activity-days";
import type { GoalMetric } from "@/domain/goal";
import { isFreeIdea } from "@/domain/ideas/project-ideas";
import type { Item } from "@/domain/item";
import type { SouvenirLink } from "@/domain/memories-growth-shared";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import type { CompletedGoal } from "./timeline";

/**
 * Réalisation rules (015 US5, research R7): a fixed, versioned list evaluated locally over the
 * user's own data. Rule ids and thresholds are stable forever — they feed the deterministic id
 * of each auto réalisation, so two devices earning one offline converge on sync (FR-020).
 * Bump `version` only when a rule's meaning changes; rows already earned keep theirs.
 */

export const ACHIEVEMENT_RULE_IDS = [
  "books_read",
  "movies_watched",
  "recipes_cooked",
  "workouts_completed",
  "practice_sessions",
  "souvenirs_added",
  "goals_completed",
  // 021 FR-048.
  "ideas_realized",
  // 020 FR-028.
  "code_projects_added",
  "code_progress_days",
  // 022 FR-079.
  "composition_sessions",
  "compositions_finished",
  "compositions_released",
] as const;
export type AchievementRuleId = (typeof ACHIEVEMENT_RULE_IDS)[number];

/** One counted moment; the N-th one (oldest first) is the day threshold N was reached. */
export type AchievementEvent = {
  occurredOn: string;
  /** Orders same-day events (instant, then source id) so the N-th is the same everywhere. */
  sortKey: string;
  /** What earned it, when it has a page (the 10th book, the first workout…). */
  link?: SouvenirLink;
};

/** Everything the rules count, read once per evaluation (all time, up to today). */
export type AchievementRuleInputs = {
  /** Récap (011) domain events, so Réalisations, Objectifs and Récap count the same things. */
  domainEvents: readonly RecapAchievement[];
  /** Movie items that are series: finishing one is not « un film vu ». */
  seriesIds: ReadonlySet<string>;
  /** Live souvenirs. */
  souvenirs: readonly Souvenir[];
  /** Goals that reached their target (015 US3); empty until goal progress is wired. */
  completedGoals: readonly CompletedGoal[];
  /** 021: live ideas in the réalisée state, each counted on the day of its state stamp. */
  realizedIdeas: readonly Item[];
  /** Projets de code (020 FR-028): deleted ones included or not, they are filtered here. */
  codeProjects?: readonly { id: string; createdAt: string; deletedAt: string | null }[];
  /** 022: compositions with their release day; deleted ones and those without are filtered here. */
  releasedCompositions?: readonly {
    id: string;
    releasedOn?: string | null;
    deletedAt: string | null;
  }[];
  timeZone: string;
};

export type AchievementRule = {
  ruleId: AchievementRuleId;
  version: number;
  metric: GoalMetric | "goals_completed" | "ideas_realized" | "code_projects" | "code_progress";
  thresholds: readonly number[];
  /**
   * i18n plural base (`<key>_one` « Premier livre lu » / `<key>_other` « {count} livres lus »),
   * rendered once at creation and stored, so later copy changes never rename an earned row.
   */
  titleKey: `progression.achievement.rule.${AchievementRuleId}`;
  /** Every counted event, oldest first. */
  countEvents(inputs: AchievementRuleInputs): AchievementEvent[];
};

/** Domains whose récap events feed a rule. */
export const ACHIEVEMENT_EVENT_DOMAINS: readonly RecapDomainId[] = [
  "book",
  "movie",
  "recipe",
  "fitness",
  "music_track",
  "code",
];

function compareEvents(a: AchievementEvent, b: AchievementEvent): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? -1 : 1;
  if (a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? -1 : 1;
  return 0;
}

function sourceId(event: RecapAchievement): string {
  return (
    event.sourceItemId ??
    event.sourceWorkoutId ??
    event.sourcePracticeLogId ??
    // A session line names its composition too: the session is the source (022).
    event.sourceCompositionSessionId ??
    event.sourceCompositionId ??
    event.sourceDjSetId ??
    event.sourceCodeProgressId ??
    `${event.sortInstant}|${event.title}`
  );
}

const itemLink = (event: RecapAchievement): SouvenirLink | undefined =>
  event.sourceItemId ? { kind: "item", id: event.sourceItemId } : undefined;

const workoutLink = (event: RecapAchievement): SouvenirLink | undefined =>
  event.sourceWorkoutId ? { kind: "fitness_workout", id: event.sourceWorkoutId } : undefined;

const noLink = (): undefined => undefined;

/**
 * Matching domain events, oldest first, keeping the first per source: one line per film, each
 * recipe on the day it was first cooked (a book, a workout or a practice log is one line anyway).
 */
function firstPerSource(
  inputs: AchievementRuleInputs,
  keep: (event: RecapAchievement) => boolean,
  linkOf: (event: RecapAchievement) => SouvenirLink | undefined,
): AchievementEvent[] {
  const pairs = inputs.domainEvents
    .filter(keep)
    .map((event) => {
      const source = sourceId(event);
      const counted: AchievementEvent = {
        occurredOn: event.occurredOn,
        sortKey: `${event.sortInstant}|${source}`,
        link: linkOf(event),
      };
      return { source, counted };
    })
    .sort((a, b) => compareEvents(a.counted, b.counted));
  const seen = new Set<string>();
  const result: AchievementEvent[] = [];
  for (const { source, counted } of pairs) {
    if (seen.has(source)) continue;
    seen.add(source);
    result.push(counted);
  }
  return result;
}

const PRACTICE_KINDS = new Set(["practice_session", "improvisation"]);

/** 022: each live composition with a release day, on that day, oldest first. No link. */
function releasedCompositionEvents(inputs: AchievementRuleInputs): AchievementEvent[] {
  return (inputs.releasedCompositions ?? [])
    .filter((row) => row.deletedAt === null && row.releasedOn != null)
    .map((row) => ({ occurredOn: row.releasedOn!, sortKey: `${row.releasedOn}|${row.id}` }))
    .sort(compareEvents);
}

const isMusicLine = (event: RecapAchievement, kind: string): boolean =>
  event.domainId === "music_track" && event.musicLineKind === kind;

/**
 * 021: each live réalisée idea on the Europe/Paris day of its last state change (the status
 * stamp; the day it was noted when the stamp is missing), oldest first. No link (FR-064).
 */
function realizedIdeaEvents(inputs: AchievementRuleInputs): AchievementEvent[] {
  // 024 FR-021: free ideas only; a live project's ideas count as days of code instead.
  const liveProjects = new Set(
    (inputs.codeProjects ?? [])
      .filter((project) => project.deletedAt === null)
      .map((project) => project.id),
  );
  return inputs.realizedIdeas
    .filter((item) => item.type === "idea" && item.status === "realized" && item.deletedAt === null)
    .filter((item) => isFreeIdea(item, liveProjects))
    .map((item) => {
      const stamp = item.fieldsUpdatedAt.status;
      const day =
        (stamp !== undefined ? fieldStampToLocalDateKey(stamp, inputs.timeZone) : null) ??
        toLocalDateKey(item.createdAt, inputs.timeZone) ??
        item.createdAt.slice(0, 10);
      const ms =
        (stamp !== undefined ? fieldStampToEpochMs(stamp) : null) ?? Date.parse(item.createdAt);
      return { occurredOn: day, sortKey: `${String(ms).padStart(16, "0")}|${item.id}` };
    })
    .sort(compareEvents);
}

export const ACHIEVEMENT_RULES: readonly AchievementRule[] = [
  {
    ruleId: "books_read",
    version: 1,
    metric: "books",
    thresholds: [1, 10, 25, 50, 100, 250],
    titleKey: "progression.achievement.rule.books_read",
    countEvents: (inputs) => firstPerSource(inputs, (event) => event.domainId === "book", itemLink),
  },
  {
    ruleId: "movies_watched",
    version: 1,
    metric: "movies",
    thresholds: [1, 10, 50, 100, 250],
    titleKey: "progression.achievement.rule.movies_watched",
    // Films only: episode lines carry a subtitle (« S1E2 »), finished series are not films.
    countEvents: (inputs) =>
      firstPerSource(
        inputs,
        (event) =>
          event.domainId === "movie" &&
          !event.subtitle &&
          !(event.sourceItemId !== undefined && inputs.seriesIds.has(event.sourceItemId)),
        itemLink,
      ),
  },
  {
    ruleId: "recipes_cooked",
    version: 1,
    metric: "recipes",
    thresholds: [1, 10, 25, 50],
    titleKey: "progression.achievement.rule.recipes_cooked",
    countEvents: (inputs) =>
      firstPerSource(inputs, (event) => event.domainId === "recipe", itemLink),
  },
  {
    ruleId: "workouts_completed",
    version: 1,
    metric: "fitness",
    thresholds: [1, 10, 50, 100, 250],
    titleKey: "progression.achievement.rule.workouts_completed",
    countEvents: (inputs) =>
      firstPerSource(inputs, (event) => event.domainId === "fitness", workoutLink),
  },
  {
    ruleId: "practice_sessions",
    version: 1,
    metric: "music_practice",
    thresholds: [1, 10, 50, 100],
    titleKey: "progression.achievement.rule.practice_sessions",
    countEvents: (inputs) =>
      firstPerSource(
        inputs,
        (event) =>
          event.domainId === "music_track" &&
          event.musicLineKind !== undefined &&
          PRACTICE_KINDS.has(event.musicLineKind),
        noLink,
      ),
  },
  {
    ruleId: "souvenirs_added",
    version: 1,
    metric: "souvenirs",
    thresholds: [1, 10, 50, 100],
    titleKey: "progression.achievement.rule.souvenirs_added",
    // « Noté » is the day the souvenir was added, not the day it recalls (often years ago).
    countEvents: (inputs) =>
      inputs.souvenirs
        .filter((souvenir) => souvenir.deletedAt === null)
        .map((souvenir) => ({
          occurredOn: toLocalDateKey(souvenir.createdAt, inputs.timeZone) ?? souvenir.occurredOn,
          sortKey: `${souvenir.createdAt}|${souvenir.id}`,
        }))
        .sort(compareEvents),
  },
  {
    ruleId: "goals_completed",
    version: 1,
    metric: "goals_completed",
    thresholds: [1, 5, 10],
    titleKey: "progression.achievement.rule.goals_completed",
    countEvents: (inputs) =>
      inputs.completedGoals
        .map((goal) => ({
          occurredOn: goal.completedOn,
          sortKey: `${goal.completedOn}|${goal.goalId}`,
        }))
        .sort(compareEvents),
  },
  {
    ruleId: "ideas_realized",
    version: 1,
    metric: "ideas_realized",
    thresholds: [1, 10, 25, 50, 100],
    titleKey: "progression.achievement.rule.ideas_realized",
    countEvents: realizedIdeaEvents,
  },
  {
    ruleId: "code_projects_added",
    version: 1,
    metric: "code_projects",
    thresholds: [1],
    titleKey: "progression.achievement.rule.code_projects_added",
    // As souvenirs: the day the project was noted. No link (020 research R10).
    countEvents: (inputs) =>
      (inputs.codeProjects ?? [])
        .filter((project) => project.deletedAt === null)
        .map((project) => ({
          occurredOn:
            toLocalDateKey(project.createdAt, inputs.timeZone) ?? project.createdAt.slice(0, 10),
          sortKey: `${project.createdAt}|${project.id}`,
        }))
        .sort(compareEvents),
  },
  {
    ruleId: "code_progress_days",
    version: 1,
    metric: "code_progress",
    thresholds: [10, 50, 100, 250, 500],
    titleKey: "progression.achievement.rule.code_progress_days",
    // Distinct days of code: two projects on one day count once; a back-dated day on its date.
    countEvents: (inputs) => {
      const seen = new Set<string>();
      return firstPerSource(inputs, (event) => event.domainId === "code", noLink).filter(
        (counted) => {
          if (seen.has(counted.occurredOn)) return false;
          seen.add(counted.occurredOn);
          return true;
        },
      );
    },
  },
  {
    ruleId: "composition_sessions",
    version: 1,
    metric: "music_practice",
    thresholds: [1, 10, 50, 100, 250],
    titleKey: "progression.achievement.rule.composition_sessions",
    countEvents: (inputs) =>
      firstPerSource(inputs, (event) => isMusicLine(event, "composition_session"), noLink),
  },
  {
    ruleId: "compositions_finished",
    version: 1,
    metric: "music_practice",
    thresholds: [1, 5, 10, 25, 50],
    titleKey: "progression.achievement.rule.compositions_finished",
    countEvents: (inputs) =>
      firstPerSource(inputs, (event) => isMusicLine(event, "composition_finished"), noLink),
  },
  {
    ruleId: "compositions_released",
    version: 1,
    metric: "music_practice",
    thresholds: [1, 5, 10, 25],
    titleKey: "progression.achievement.rule.compositions_released",
    countEvents: releasedCompositionEvents,
  },
];
