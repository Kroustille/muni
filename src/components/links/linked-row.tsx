import type { LinkedKind, LinkedSummary } from "@/application/links/link-view";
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
    parts.push(t("codeProjects.row.lastProgress").replace("{when}", when));
  }
  if (summary.archived === true) parts.push(t("codeProjects.page.archived"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Leading tile + title + one line of context, shared by Liés rows and LinkPicker results. */
export function LinkedRowContent({
  kind,
  summary,
}: {
  kind: LinkedKind;
  /** null: the target was deleted (« Élément supprimé »). */
  summary: LinkedSummary | null;
}) {
  const visual = linkTileVisual(kind, summary);
  const Icon = visual.icon;
  const date = !summary
    ? null
    : kind === "code_project"
      ? projectLine(summary)
      : dateLabel(summary.date);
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
          className={`truncate text-[0.9375rem] leading-snug font-semibold ${
            summary ? "text-encre" : "text-sourdine"
          }`}
        >
          {summary ? summary.title : t("links.missing")}
        </span>
        {summary && (date || summary.excerpt || typeLabel) ? (
          <span className="truncate text-[0.8125rem] text-sourdine">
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
