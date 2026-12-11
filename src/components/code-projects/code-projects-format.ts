import type { ProjectSummary } from "@/application/code-projects/derived";
import type { CodeProjectErrorCode } from "@/domain/code-project";
import type { CodeProgressErrorCode } from "@/domain/code-progress";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatDaysAgoFr } from "@/i18n/format";

export const PROJECTS_HREF = "/projects";

export function projectHref(id: string): string {
  return `${PROJECTS_HREF}/${id}`;
}

/** Row meta: « Dernière avancée : il y a 3 jours », or « Ajouté hier » before any progress. */
export function projectRowMeta(summary: ProjectSummary, today: string): string {
  if (summary.lastProgressOn !== null) {
    return t("codeProjects.row.lastProgress").replace(
      "{when}",
      formatDaysAgoFr(summary.lastProgressOn, today),
    );
  }
  return t("codeProjects.row.added").replace("{when}", formatDaysAgoFr(summary.createdOn, today));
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
  if (day === today) return t("codeProjects.toast.recordedToday").replace("{name}", projectName);
  const yesterday = shiftDay(today, -1);
  if (day === yesterday) return t("codeProjects.toast.recordedYesterday");
  return t("codeProjects.toast.recordedDay").replace("{date}", formatCalendarDateFr(day, today));
}

/** `YYYY-MM-DD` plus `delta` calendar days. */
export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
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
