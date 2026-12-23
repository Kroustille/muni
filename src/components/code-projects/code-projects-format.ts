import type { ProjectSummary } from "@/application/code-projects/derived";
import { dayLabelKind, type ProgressSummary } from "@/application/code-projects/history";
import {
  CodeProjectError,
  cleanCodeProjectUrl,
  type CodeProjectErrorCode,
} from "@/domain/code-project";
import type { CodeProgressErrorCode } from "@/domain/code-progress";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { ProjectIdeaGlance } from "@/domain/ideas/project-ideas";
import { t, tPlural } from "@/i18n";
import {
  formatCalendarDateFr,
  formatDaysAgoFr,
  formatMonthYearFr,
  formatWeekdayDateFr,
} from "@/i18n/format";

export const PROJECTS_HREF = "/projects";

export function projectHref(id: string): string {
  return `${PROJECTS_HREF}/${id}`;
}

/** Row meta: « Dernière avancée : il y a 3 jours », or « Ajouté hier » before any progress. */
export function projectRowMeta(summary: ProjectSummary, today: string): string {
  if (summary.lastProgressOn !== null) {
    return t("codeProjects.row.lastProgress", {
      when: formatDaysAgoFr(summary.lastProgressOn, today),
    });
  }
  return t("codeProjects.row.added", { when: formatDaysAgoFr(summary.createdOn, today) });
}

/** 024 FR-018: « 4 idées · Prochaine : Export CSV », or null without open ideas. */
export function projectIdeaGlanceText(glance: ProjectIdeaGlance | null | undefined): string | null {
  if (glance == null || glance.next === null || glance.openCount === 0) return null;
  return tPlural("projectIdeas.glance.countNext", glance.openCount, {
    title: ideaDisplayTitle(glance.next),
  });
}

/** 024 FR-019: « Prochaine : Export CSV » (Aujourd'hui), or null without open ideas. */
export function projectIdeaNextText(glance: ProjectIdeaGlance | null | undefined): string | null {
  if (glance == null || glance.next === null) return null;
  return t("projectIdeas.glance.next", { title: ideaDisplayTitle(glance.next) });
}

const LINK_MAX = 42;

/**
 * A link as shown on the page: `forge.example/someone/carnet`, without the scheme, `www.` or a
 * trailing slash, and with an ellipsis in the middle when it is long.
 */
export function displayProjectLink(url: string): string {
  const bare = url
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/$/, "");
  if (bare.length <= LINK_MAX) return bare;
  const head = Math.ceil((LINK_MAX - 1) / 2);
  const tail = LINK_MAX - 1 - head;
  return `${bare.slice(0, head)}…${bare.slice(bare.length - tail)}`;
}

/** The toast after a tap: today names the project; another day names the day. */
export function recordedToast(projectName: string, day: string, today: string): string {
  if (day === today) return t("codeProjects.toast.recordedToday", { name: projectName });
  const yesterday = shiftDay(today, -1);
  if (day === yesterday) return t("codeProjects.toast.recordedYesterday");
  return t("codeProjects.toast.recordedDay", { date: formatCalendarDateFr(day, today) });
}

/** `YYYY-MM-DD` plus `delta` calendar days. */
export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
}

/** A history row's day: « aujourd'hui », « hier », « mercredi 9 décembre », « 9 déc. 2025 ». */
export function historyDayLabel(day: string, today: string): string {
  switch (dayLabelKind(day, today)) {
    case "today":
      return t("date.today");
    case "yesterday":
      return t("date.yesterday");
    case "weekday":
      return formatWeekdayDateFr(day);
    case "otherYear":
      return formatCalendarDateFr(day, today);
  }
}

/** A month heading (« décembre 2026 », shown as a surtitre). */
export function historyMonthLabel(month: string): string {
  return formatMonthYearFr(month);
}

/** « 14 jours d'avancée, dont 5 ce mois-ci » · « 1 jour d'avancée » (« dont 0 » left out). */
export function progressSummaryText(summary: ProgressSummary): string {
  const days = tPlural("codeProjects.page.summary", summary.total);
  if (summary.thisMonth === 0) return days;
  return tPlural("codeProjects.page.summaryMonth", summary.thisMonth, { days });
}

export function projectFieldError(
  code: CodeProjectErrorCode | CodeProgressErrorCode | "save_failed",
): string {
  switch (code) {
    case "name_required":
      return t("codeProjects.field.nameRequired");
    case "name_too_long":
      return t("codeProjects.field.nameTooLong");
    case "url_invalid":
      return t("codeProjects.field.urlInvalid");
    case "url_too_long":
      return t("codeProjects.field.urlTooLong");
    case "future_day":
    case "invalid_day":
      return t("codeProjects.dayPicker.future");
    default:
      return t("codeProjects.error.saveFailed");
  }
}

/** What is expected of a project's link, or null when this one is valid. */
export function projectLinkIssue(url: string): string | null {
  try {
    cleanCodeProjectUrl(url);
    return null;
  } catch (error) {
    return projectFieldError(error instanceof CodeProjectError ? error.code : "url_invalid");
  }
}
