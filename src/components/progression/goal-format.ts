import type { LucideIcon } from "lucide-react";
import { Sprout } from "lucide-react";

import type { GoalCountedEvent, GoalProgress } from "@/application/memories-growth/goal-progress";
import type { GoalPeriodPhase } from "@/application/memories-growth/goal-progress";
import type { GoalErrorCode, GoalListEntry } from "@/application/memories-growth/goal-use-cases";
import type { TimelineEntry } from "@/application/memories-growth/timeline";
import {
  domainColor,
  FEATURE_VISUAL,
  LIST_TYPE_VISUAL,
  type DomainId,
} from "@/components/list-type-visual";
import { capitalize } from "@/components/memories/souvenir-format";
import { timelineEntryHref, timelineEntryVisual } from "@/components/memories/timeline-format";
import type { Goal, GoalMetric, GoalPeriodKind } from "@/domain/goal";
import { t, tPlural, type MessageKey } from "@/i18n";
import { formatCalendarDateFr, formatMonthYearFr } from "@/i18n/format";

/** French labels and visuals of the Objectifs screens (015 US3); copy stays calm (FR-025). */

export type GoalVisual = { domain: DomainId; icon: LucideIcon };

const METRIC_VISUAL: Record<GoalMetric, GoalVisual> = {
  books: { domain: "book", icon: LIST_TYPE_VISUAL.book.icon },
  movies: { domain: "movie", icon: LIST_TYPE_VISUAL.movie.icon },
  recipes: { domain: "recipe", icon: LIST_TYPE_VISUAL.recipe.icon },
  fitness: { domain: "fitness", icon: FEATURE_VISUAL.fitness.icon },
  music_practice: { domain: "musicPractice", icon: FEATURE_VISUAL.musicPractice.icon },
  plants: { domain: "plants", icon: FEATURE_VISUAL.plants.icon },
  souvenirs: { domain: "souvenirs", icon: FEATURE_VISUAL.souvenirs.icon },
};

/** Manual goals wear the Progression sprout in the aube colours. */
const MANUAL_VISUAL: GoalVisual = { domain: "souvenirs", icon: Sprout };

export function goalVisual(goal: Pick<Goal, "metric">): GoalVisual {
  return goal.metric === null ? MANUAL_VISUAL : METRIC_VISUAL[goal.metric];
}

/** Gauge colour: the domain's, `aube-vif` for souvenirs and manual goals (3:1 on light grounds). */
export function goalGaugeColor(goal: Pick<Goal, "metric">): string {
  const { domain } = goalVisual(goal);
  return domain === "souvenirs" ? "var(--aube-vif)" : domainColor(domain);
}

export function goalMetricLabel(metric: GoalMetric): string {
  return t(`progression.goals.metric.${metric}` as MessageKey);
}

export function goalPeriodKindLabel(kind: GoalPeriodKind): string {
  return t(`progression.goals.periodKind.${kind}` as MessageKey);
}

/** « Semaine du 16 nov. », « Novembre 2026 », « 4e trimestre 2026 », « Année 2026 », « Du … au … ». */
export function goalPeriodLabel(
  goal: Pick<Goal, "periodKind" | "startDate" | "endDate">,
  today: string,
): string {
  const year = goal.startDate.slice(0, 4);
  switch (goal.periodKind) {
    case "week":
      return t("progression.goals.period.week", {
        date: formatCalendarDateFr(goal.startDate, today),
      });
    case "month":
      return capitalize(formatMonthYearFr(goal.startDate));
    case "quarter": {
      const quarter = Math.floor((Number(goal.startDate.slice(5, 7)) - 1) / 3) + 1;
      return quarter === 1
        ? t("progression.goals.period.quarter.first", { year })
        : t("progression.goals.period.quarter.nth", { n: quarter, year });
    }
    case "year":
      return t("progression.goals.period.year", { year });
    case "custom":
      return t("progression.goals.period.custom", {
        start: formatCalendarDateFr(goal.startDate, today),
        end: formatCalendarDateFr(goal.endDate, today),
      });
  }
}

/** « Livres lus · 3 », « Mes check-ins · 3 », « Simplement fait / pas fait ». */
export function goalFollowLabel(goal: Pick<Goal, "targetKind" | "metric" | "targetCount">): string {
  if (goal.targetKind === "done") return t("progression.goals.type.done");
  const what =
    goal.metric === null ? t("progression.goals.follow.checkins") : goalMetricLabel(goal.metric);
  return t("progression.goals.follow.count", { what, count: goal.targetCount ?? 0 });
}

/** Where the goal stands in time: « Jusqu'au 30 nov. », « Atteint le 12 nov. »… */
export function goalPhaseLine(
  goal: Pick<Goal, "startDate" | "endDate">,
  progress: Pick<GoalProgress, "completedOn">,
  phase: GoalPeriodPhase,
  today: string,
): string {
  // Always a date: « Atteint le hier » would not read.
  const date = (day: string) => formatCalendarDateFr(day, today);
  if (progress.completedOn !== null) {
    return t("progression.goals.period.reachedOn", { date: date(progress.completedOn) });
  }
  if (phase === "upcoming") {
    return t("progression.goals.period.upcoming", { date: date(goal.startDate) });
  }
  if (phase === "ended") {
    return t("progression.goals.period.endedOn", { date: date(goal.endDate) });
  }
  return t("progression.goals.period.until", { date: date(goal.endDate) });
}

/**
 * The progress line, never framed as a failure (FR-018): « 1 sur 3 », « 3 sur 3 — objectif
 * atteint », « 8 sur 12 — belle année de lecture », « 2 sur 5 — chaque pas compte ».
 */
export function goalResultLine(
  goal: Pick<Goal, "targetKind" | "metric" | "periodKind">,
  progress: Pick<GoalProgress, "count" | "target" | "isComplete">,
  phase: GoalPeriodPhase,
): string {
  if (goal.targetKind === "done") {
    if (progress.isComplete) return t("progression.goals.done.reached");
    return t(phase === "ended" ? "progression.goals.done.ended" : "progression.goals.done.open");
  }
  const values = { count: progress.count, target: progress.target ?? 0 };
  if (progress.isComplete) return t("progression.goals.result.reached", values);
  if (phase !== "ended") return t("progression.goals.progress", values);
  if (goal.metric === null) return t("progression.goals.result.manual", values);
  return t("progression.goals.result.ended", {
    ...values,
    period: t(`progression.goals.result.period.${goal.periodKind}` as MessageKey),
    domain: t(`progression.goals.result.domain.${goal.metric}` as MessageKey),
  });
}

/** The row title: the user's own words, or « 20 livres en 2026 » for an annual goal. */
export function goalEntryTitle(entry: GoalListEntry): string {
  if (entry.source === "goal") return entry.goal.title;
  const base =
    entry.goal.metric === "books"
      ? "progression.goals.annual.books"
      : "progression.goals.annual.movies";
  return tPlural(base, entry.goal.targetCount, { year: entry.goal.year });
}

export function goalEntryHref(entry: GoalListEntry): string {
  return entry.source === "goal" ? `/progression/objectifs/${entry.goal.id}` : entry.goal.href;
}

/** Share of the target reached, 0–1 (a `done` goal is all or nothing). */
export function goalRatio(progress: Pick<GoalProgress, "count" | "target">): number {
  if (progress.target === null || progress.target <= 0) return 0;
  return Math.min(1, progress.count / progress.target);
}

export type CountedEventView = {
  key: string;
  label: string;
  title: string;
  domain: DomainId;
  icon: LucideIcon;
  href: string | null;
  occurredOn: string;
};

/** One line of « Ce qui a compté », with the Fil de vie labels and links. */
export function countedEventView(event: GoalCountedEvent, index: number): CountedEventView {
  if (event.kind === "souvenir") {
    return {
      key: `souvenir:${event.souvenirId}`,
      label: t("memories.timeline.kind.souvenir"),
      title: event.title,
      domain: "souvenirs",
      icon: FEATURE_VISUAL.souvenirs.icon,
      href: `/souvenirs/${event.souvenirId}`,
      occurredOn: event.occurredOn,
    };
  }
  if (event.kind === "checkin") {
    return {
      key: `checkin:${event.checkinId}`,
      label: t("progression.goals.checkin.add"),
      title: event.note ?? t("progression.goals.checkin.add"),
      domain: "souvenirs",
      icon: Sprout,
      href: null,
      occurredOn: event.occurredOn,
    };
  }
  const entry: TimelineEntry = {
    kind: "domain",
    occurredOn: event.occurredOn,
    sortInstant: event.sortInstant,
    achievement: event.achievement,
    item: null,
  };
  const visual = timelineEntryVisual(entry);
  return {
    key: `domain:${index}:${event.sortInstant}:${event.achievement.title}`,
    label: visual.label,
    title: event.achievement.title,
    domain: visual.domain,
    icon: visual.icon,
    href: timelineEntryHref(entry),
    occurredOn: event.occurredOn,
  };
}

const ERROR_MESSAGE: Record<GoalErrorCode | "save_failed", MessageKey> = {
  title_required: "validation.titleRequired",
  title_too_long: "progression.goals.error.titleTooLong",
  invalid_period: "progression.goals.error.invalidPeriod",
  period_too_long: "progression.goals.error.periodTooLong",
  metric_required: "progression.goals.error.metricRequired",
  target_required: "progression.goals.error.targetRequired",
  target_too_large: "progression.goals.error.targetTooLarge",
  invalid_date: "progression.goals.error.invalidDate",
  future_date: "progression.goals.error.futureDate",
  outside_period: "progression.goals.error.outsidePeriod",
  checkin_not_allowed: "progression.goals.error.checkinNotAllowed",
  note_too_long: "progression.goals.error.noteTooLong",
  reflection_too_long: "progression.goals.error.reflectionTooLong",
  not_found: "progression.goals.error.notFound",
  save_failed: "progression.goals.error.saveFailed",
};

export function goalErrorMessage(code: GoalErrorCode | "save_failed"): string {
  return t(ERROR_MESSAGE[code]);
}
