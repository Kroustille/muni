import type { LinkedKind, LinkedSummary, LinkRole } from "@/application/links/link-view";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { formatCalendarDateFr, formatDaysAgoFr, formatTimestampDateFr } from "@/i18n/format";
import { t, type MessageKey } from "@/i18n";
import { linkTileVisual } from "./link-visual";

function dateLabel(date: string | null): string | null {
  if (date === null) return null;
  const today = localCalendarDate();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return formatCalendarDateFr(date, today);
  return formatTimestampDateFr(date, today, Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** A project (020): « Dernière avancée : hier », « Archivé ». */
function projectLine(summary: LinkedSummary): string | null {
  const parts: string[] = [];
  if (summary.date !== null) {
    const when = formatDaysAgoFr(summary.date, localCalendarDate());
    parts.push(t("codeProjects.row.lastProgress", { when }));
  }
  if (summary.archived === true) parts.push(t("codeProjects.page.archived"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** « T'a conseillé », « Prêté depuis le 8 nov. » (017): what a person is to this item. */
export function roleLine(
  role: LinkRole | undefined,
  since: string | null | undefined,
): string | null {
  if (role === "recommended_by") return t("links.role.recommended_by");
  if (role === "loaned_to") {
    return since
      ? t("links.role.loanedSince", { date: formatCalendarDateFr(since, localCalendarDate()) })
      : t("links.role.loaned_to");
  }
  return null;
}

/** Leading tile + title + one line of context, shared by Liés rows and LinkPicker results. */
export function LinkedRowContent({
  kind,
  summary,
  detail = null,
}: {
  kind: LinkedKind;
  /** null: the target was deleted (« Élément supprimé »). */
  summary: LinkedSummary | null;
  /** 017: the role line, in place of the date (« T'a conseillé »). */
  detail?: string | null;
}) {
  const visual = linkTileVisual(kind, summary);
  const Icon = visual.icon;
  // People and places show their note, never a date (017).
  const named = kind === "person" || kind === "place";
  const date = !summary
    ? null
    : detail !== null
      ? detail
      : kind === "code_project"
        ? projectLine(summary)
        : named
          ? null
          : dateLabel(summary.date);
  const title = !summary
    ? t("links.missing")
    : summary.deleted
      ? t("links.deleted", { name: summary.title })
      : summary.title;
  const typeLabel =
    kind === "item" && summary?.itemType ? t(`type.${summary.itemType}` as MessageKey) : null;

  return (
    <>
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: visual.tint, color: visual.color }}
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span
          className={`[overflow-wrap:anywhere] hyphens-auto text-[0.9375rem] leading-snug font-semibold ${
            summary && !summary.deleted ? "text-encre" : "text-sourdine"
          }`}
        >
          {title}
        </span>
        {summary && (date || summary.excerpt || typeLabel) ? (
          <span
            // An excerpt is a glimpse, on one line; « Prêté depuis le 22 déc. » is read whole.
            className={`text-[0.8125rem] text-sourdine ${detail === null ? "truncate" : "[overflow-wrap:anywhere] hyphens-auto"}`}
          >
            {typeLabel ?? date}
            {summary.excerpt ? (
              <>
                {typeLabel || date ? " · " : ""}
                <span className="font-voice text-[0.875rem] text-encre/80">{summary.excerpt}</span>
              </>
            ) : null}
          </span>
        ) : null}
      </span>
    </>
  );
}
