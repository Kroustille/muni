"use client";

import type { RowIndicator, RowMetaPart } from "@/application/lists/list-view";
import { recommenderLabel } from "@/components/fields/labels";
import { Stars } from "@/components/ui/Stars";
import { t, tPlural, type MessageKey } from "@/i18n";
import { formatDaysAgoFr, formatMonthShortFr } from "@/i18n/format";

/** Today on this device as YYYY-MM-DD (list dates are device-local). */
export function localTodayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function metaPartText(part: RowMetaPart, todayKey: string): string {
  switch (part.kind) {
    case "text":
      return part.value;
    case "page":
      return t("list.meta.page").replace("{page}", String(part.page));
    case "finished":
      return formatMonthShortFr(part.date, todayKey);
    case "year":
      return String(part.year);
    case "series":
      return t("movies.mediaKind.series");
    case "recommendedBy":
      return recommenderLabel(part.name);
    case "ingredients":
      return tPlural("list.meta.ingredients", part.count);
    case "idea":
      return t(`ideas.meta.${part.state}` as MessageKey).replace(
        "{when}",
        formatDaysAgoFr(part.date, todayKey),
      );
  }
}

/** One meta line: « Jean-Baptiste Andrea · p. 212 », « Hervé Le Tellier · nov. ». */
export function formatRowMeta(parts: readonly RowMetaPart[], todayKey: string): string {
  return parts.map((part) => metaPartText(part, todayKey)).join(" · ");
}

const PILL =
  "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap tabular-nums";

/** The single trailing indicator of a row. */
export function RowIndicatorView({ indicator }: { indicator: RowIndicator }) {
  if (indicator === null) return null;
  switch (indicator.kind) {
    case "progress": {
      const percent = String(indicator.percent);
      return (
        <span className={`${PILL} bg-plume-pale text-plume`}>
          <span aria-hidden>{t("list.indicator.progress").replace("{percent}", percent)}</span>
          <span className="sr-only">
            {t("list.indicator.progressLabel").replace("{percent}", percent)}
          </span>
        </span>
      );
    }
    case "nextEpisode":
      return (
        <span className={`${PILL} bg-plume-pale text-plume`}>
          <span aria-hidden>{indicator.episode}</span>
          <span className="sr-only">
            {t("list.indicator.nextEpisodeLabel").replace("{episode}", indicator.episode)}
          </span>
        </span>
      );
    case "loan":
      return (
        <span className={`${PILL} border border-trait bg-carte text-sourdine`}>
          {t("list.indicator.loan")}
        </span>
      );
    case "stars":
      return <Stars value={indicator.value} size="sm" />;
  }
}
