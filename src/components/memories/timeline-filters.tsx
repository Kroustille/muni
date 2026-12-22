"use client";

import { useState } from "react";

import { monthKey, type TimelineMonthKey } from "@/application/memories-growth/timeline";
import {
  ALL_TIMELINE_FILTER,
  isAllTimelineFilter,
  isTimelineChipSelected,
  TIMELINE_CHIPS,
  toggleTimelineChip,
  type TimelineChip,
  type TimelineFilter,
} from "@/application/memories-growth/timeline-filter";
import { Sheet } from "@/components/ui/Sheet";
import { FilterChip } from "@/components/ui/Chip";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { t, type MessageKey } from "@/i18n";
import { formatMonthShortFr } from "@/i18n/format";
import { capitalize } from "./souvenir-format";
import { timelineDotColor } from "./timeline-entry";
import { RECAP_DOMAIN_VISUAL } from "./timeline-format";

const CHIP_LABEL: Record<TimelineChip, MessageKey> = {
  souvenirs: "memories.timeline.filter.souvenirs",
  achievements: "memories.timeline.filter.achievements",
  ideas: "memories.timeline.filter.ideas",
  book: "memories.timeline.filter.book",
  movie: "memories.timeline.filter.movie",
  music_track: "memories.timeline.filter.music_track",
  recipe: "memories.timeline.filter.recipe",
  fitness: "memories.timeline.filter.fitness",
  plants: "memories.timeline.filter.plants",
  code: "memories.timeline.filter.code",
};

function chipColor(chip: TimelineChip): string {
  // Réalisations share the aube moment motif; the label tells them apart (never colour alone).
  if (chip === "achievements") return "var(--aube-texte)";
  if (chip === "ideas") return timelineDotColor("idea");
  return timelineDotColor(chip === "souvenirs" ? "souvenirs" : RECAP_DOMAIN_VISUAL[chip].domain);
}

/**
 * « Tout · Souvenirs · Livres · … » in one horizontally scrolling row (spec US2 AS2). Each
 * domain chip carries its colour swatch, as in the récap legend.
 */
export function TimelineFilters({
  filter,
  onChange,
}: {
  filter: TimelineFilter;
  onChange: (filter: TimelineFilter) => void;
}) {
  const all = isAllTimelineFilter(filter);
  return (
    <div
      role="group"
      aria-label={t("memories.timeline.filter.label")}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      data-testid="timeline-filters"
    >
      <FilterChip
        selected={all}
        onClick={() => onChange(ALL_TIMELINE_FILTER)}
        className="shrink-0"
        data-testid="timeline-filter-all"
      >
        {t("memories.timeline.filter.all")}
      </FilterChip>
      {TIMELINE_CHIPS.map((chip) => (
        <FilterChip
          key={chip}
          selected={isTimelineChipSelected(filter, chip)}
          onClick={() => onChange(toggleTimelineChip(filter, chip))}
          className="shrink-0 whitespace-nowrap"
          data-testid={`timeline-filter-${chip}`}
        >
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-[3px]"
            style={{ backgroundColor: chipColor(chip) }}
          />
          {t(CHIP_LABEL[chip])}
        </FilterChip>
      ))}
    </div>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/**
 * « Aller à… »: a year row and a month grid (spec US2 AS3). Only months up to today can be
 * picked; years start at the earliest moment known.
 */
export function TimelineJumpSheet({
  open,
  onClose,
  current,
  today,
  earliestDate,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  current: TimelineMonthKey;
  today: string;
  earliestDate: string | null;
  onPick: (month: TimelineMonthKey) => void;
}) {
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const firstYear = Math.min(
    current.year,
    earliestDate ? Number(earliestDate.slice(0, 4)) : todayYear,
  );
  const years = Array.from({ length: todayYear - firstYear + 1 }, (_, index) => todayYear - index);
  const [year, setYear] = useState(current.year);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("memories.timeline.jump.title")}
      testId="timeline-jump-sheet"
    >
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2" aria-labelledby="timeline-jump-year">
          <h3 id="timeline-jump-year" className="surtitre">
            {t("memories.timeline.jump.year")}
          </h3>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            {years.map((option) => (
              <FilterChip
                key={option}
                selected={option === year}
                onClick={() => setYear(option)}
                className="shrink-0 tabular-nums"
                data-testid={`timeline-jump-year-${option}`}
              >
                {option}
              </FilterChip>
            ))}
          </div>
        </section>
        <section className="@container flex flex-col gap-2" aria-labelledby="timeline-jump-month">
          <h3 id="timeline-jump-month" className="surtitre">
            {t("memories.timeline.jump.month")}
          </h3>
          {/* Two across where large text leaves three no margin around « Sept. ». */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 @max-[9rem]:grid-cols-2">
            {MONTHS.map((month) => {
              const key = { year, month };
              const label = monthKey(key);
              const future = year > todayYear || (year === todayYear && month > todayMonth);
              const selected = year === current.year && month === current.month;
              return (
                <button
                  key={month}
                  type="button"
                  disabled={future}
                  aria-pressed={selected}
                  onClick={() => onPick(key)}
                  className={filterChipClasses(
                    selected,
                    "justify-center rounded-control disabled:cursor-not-allowed disabled:opacity-40",
                  )}
                  data-testid={`timeline-jump-month-${label}`}
                >
                  {/* The name starts with the word on screen, for those who say it aloud. */}
                  {capitalize(formatMonthShortFr(label, label))}
                  <span className="sr-only"> {year}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </Sheet>
  );
}
