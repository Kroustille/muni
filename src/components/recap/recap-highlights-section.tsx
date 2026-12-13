"use client";

import { Feather, Flag, Sprout, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { highlightsTimelineHref } from "@/application/memories-growth/highlights";
import { FavouriteMark } from "@/components/memories/souvenir-chips";
import type { MemoriesHighlights } from "@/domain/memories-highlights";
import type { RecapPeriodResolved } from "@/domain/recap";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t, tPlural } from "@/i18n";
import { highlightRows, type HighlightRow } from "./recap-highlights-rows";

const ICON: Record<HighlightRow["kind"], LucideIcon> = {
  souvenir: Feather,
  achievement: Sprout,
  goal: Flag,
};

function HighlightLink({ row }: { row: HighlightRow }) {
  const Icon = ICON[row.kind];
  return (
    <Link
      href={row.href}
      className="grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-control py-2 hover:bg-[color-mix(in_srgb,var(--aube-pale)_60%,transparent)]"
      data-testid="recap-highlight"
      data-kind={row.kind}
    >
      <span
        aria-hidden
        className="flex size-9 items-center justify-center rounded-[10px] bg-carte text-aube-texte"
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold break-words text-encre">{row.title}</span>
        <span className="text-sm text-sourdine">{row.meta}</span>
      </span>
      {row.favourite ? <FavouriteMark /> : <span />}
    </Link>
  );
}

/**
 * « Moments forts » of a monthly or yearly récap (015 US6, FR-024) on the aube motif kept for
 * moments: the period's souvenirs (favourites first, at most 10), réalisations and goals
 * reached, then the way to the same period in the Fil de vie.
 */
export function RecapHighlightsSection({
  highlights,
  period,
}: {
  highlights: MemoriesHighlights;
  period: RecapPeriodResolved;
}) {
  const { souvenirs, moments } = highlightRows(highlights, localCalendarDate());
  return (
    <section
      aria-labelledby="recap-highlights-title"
      className="flex flex-col gap-1 rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_70%)] px-4 pt-3 pb-2"
      data-testid="recap-highlights"
    >
      <h2 id="recap-highlights-title" className="text-lg">
        {t("memories.highlights.title")}
      </h2>
      <ul className="flex flex-col">
        {souvenirs.map((row) => (
          <li key={row.key} className="border-t border-trait first:border-t-0">
            <HighlightLink row={row} />
          </li>
        ))}
        {highlights.moreSouvenirs > 0 ? (
          <li
            className="border-t border-trait py-2 text-sm text-sourdine first:border-t-0"
            data-testid="recap-highlights-more"
          >
            {tPlural("memories.highlights.more", highlights.moreSouvenirs)}
          </li>
        ) : null}
        {moments.map((row) => (
          <li key={row.key} className="border-t border-trait first:border-t-0">
            <HighlightLink row={row} />
          </li>
        ))}
      </ul>
      <Link
        href={highlightsTimelineHref(period)}
        className="-mx-3 flex min-h-11 items-center self-start rounded-control px-3 text-sm font-semibold text-plume hover:underline"
        data-testid="recap-highlights-timeline"
      >
        {t("memories.highlights.timeline")}
      </Link>
    </section>
  );
}
