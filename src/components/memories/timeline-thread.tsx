"use client";

import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";

import { isCountedEntry, timelineEntryKey } from "@/application/memories-growth/life-ledger";
import type { LifeThread, ThreadMonth } from "@/application/memories-growth/life-thread";
import {
  monthKey,
  type TimelineEntry,
  type TimelineMonthKey,
} from "@/application/memories-growth/timeline";
import { Button } from "@/components/ui/Button";
import { t, tPlural } from "@/i18n";
import { formatMonthYearFr } from "@/i18n/format";
import { timelineDotColor, TimelineEntryCard } from "./timeline-entry";
import { timelineDayLabel, timelineEntryVisual, timelineMonthLabel } from "./timeline-format";
import { useKeptPlace } from "./use-reading-place";
import { useResolvedLinks } from "./use-souvenirs";

type ResolvedLinks = ReturnType<typeof useResolvedLinks>;

/** « Plus tôt »: the period ends here, the thread goes on. */
function Earlier({ as: Tag }: { as: "p" | "li" }) {
  return (
    <Tag
      className="flex items-center gap-3 text-sm font-semibold text-sourdine"
      data-testid="timeline-earlier"
    >
      {t("memories.timeline.earlier")}
      <span aria-hidden className="h-px flex-1 bg-trait" />
    </Tag>
  );
}

function ThreadLine({
  entry,
  resolvedLinks,
}: {
  entry: TimelineEntry;
  resolvedLinks: ResolvedLinks;
}) {
  return (
    <li
      className="relative"
      data-testid="timeline-entry"
      data-kind={entry.kind}
      data-counted={isCountedEntry(entry)}
    >
      <span
        aria-hidden
        className="absolute top-4 -left-[1.1875rem] size-2.5 rounded-full ring-[3px] ring-brume"
        style={{ backgroundColor: timelineDotColor(timelineEntryVisual(entry).domain) }}
      />
      <TimelineEntryCard entry={entry} resolvedLinks={resolvedLinks} />
    </li>
  );
}

function MonthSection({
  month,
  today,
  earlierFrom,
  resolvedLinks,
}: {
  month: ThreadMonth;
  today: string;
  /** The day « Plus tôt » goes above, when it is inside this month. */
  earlierFrom: string | null;
  resolvedLinks: ResolvedLinks;
}) {
  const key = monthKey(month);
  const label = timelineMonthLabel(month);
  const count = month.days.reduce((sum, day) => sum + day.entries.length, 0);
  return (
    <section
      aria-labelledby={`fil-${key}`}
      className="flex flex-col gap-3"
      data-testid="timeline-month"
      data-month={key}
    >
      <h2
        id={`fil-${key}`}
        className="sticky top-safe z-10 -mx-4 flex flex-wrap items-baseline gap-x-2 bg-brume px-4 py-2 text-[1.375rem] font-extrabold"
      >
        {label.month}
        <span className="font-sans text-sm font-semibold text-sourdine">
          {month.whole
            ? `${label.year} · ${tPlural("memories.timeline.monthCount", count)}`
            : label.year}
        </span>
      </h2>
      <ol className="relative flex flex-col gap-5 pl-5 before:absolute before:top-2 before:bottom-2 before:left-[0.3125rem] before:w-0.5 before:rounded-full before:bg-trait">
        {month.days.map((day) => (
          <Fragment key={day.date}>
            {day.date === earlierFrom ? <Earlier as="li" /> : null}
            <li className="flex flex-col gap-2" data-testid="timeline-day" data-date={day.date}>
              <h3 className="surtitre relative">
                <span
                  aria-hidden
                  className="absolute top-1/2 -left-[1.125rem] size-2 -translate-y-1/2 rounded-full border-2 border-sourdine bg-brume"
                />
                {timelineDayLabel(day.date, today)}
              </h3>
              <ul className="flex flex-col gap-2">
                {day.entries.map((entry) => (
                  <ThreadLine
                    key={timelineEntryKey(entry)}
                    entry={entry}
                    resolvedLinks={resolvedLinks}
                  />
                ))}
              </ul>
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}

/** Adds the next month when the user nears the end; the button is the keyboard path. */
function LoadEarlier({ next, onLoad }: { next: TimelineMonthKey; onLoad: () => void }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const key = monthKey(next);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoad();
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [key, onLoad]);

  return (
    <div ref={sentinel} className="flex justify-center py-2">
      <Button variant="quiet" onClick={onLoad} data-testid="timeline-load-earlier">
        {t("memories.timeline.loadEarlier", { month: formatMonthYearFr(key) })}
      </Button>
    </div>
  );
}

/** Nothing left under the filter, or some of the period's moments hidden: never both. */
function FilterMessage({
  empty,
  hidden,
  onShowAll,
}: {
  empty: boolean;
  hidden: number;
  onShowAll: () => void;
}) {
  if (empty) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p role="status" className="text-sourdine" data-testid="timeline-filter-empty">
          {t("memories.timeline.filter.empty")}
        </p>
        <Button variant="secondary" onClick={onShowAll}>
          {t("memories.timeline.filter.showAll")}
        </Button>
      </div>
    );
  }
  if (hidden === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2" data-testid="timeline-hidden">
      <p role="status" className="text-sm text-sourdine">
        {tPlural("memories.timeline.filter.hidden", hidden)}
      </p>
      <Button variant="quiet" size="sm" className="-ml-3" onClick={onShowAll}>
        {t("memories.timeline.filter.showAll")}
      </Button>
    </div>
  );
}

/**
 * The thread of the Fil de vie (015 US2, 027 FR-020): the period's lines by month and day, newest
 * first, then what came before under « Plus tôt », one more month at a time.
 */
export function TimelineThread({
  thread,
  today,
  isAll,
  onLoadEarlier,
  onShowAll,
}: {
  thread: LifeThread;
  /** Europe/Paris calendar day. */
  today: string;
  /** The filter shows everything. */
  isAll: boolean;
  onLoadEarlier(): void;
  onShowAll(): void;
}): ReactNode {
  const { months, next, earlierFrom, hiddenInPeriod } = thread;
  const root = useRef<HTMLDivElement>(null);
  const links = useMemo(
    () =>
      months
        .flatMap(({ days }) => days)
        .flatMap(({ entries }) => entries)
        .flatMap((entry) => (entry.kind === "souvenir" ? entry.links : [])),
    [months],
  );
  const resolvedLinks = useResolvedLinks(links);
  // A souvenir's links show a moment after it, and make its card taller.
  useKeptPlace(root, resolvedLinks);

  const empty = months.length === 0;
  return (
    <div ref={root} className="flex flex-col gap-6 [overflow-anchor:none]" data-testid="timeline">
      <FilterMessage empty={empty && !isAll} hidden={hiddenInPeriod} onShowAll={onShowAll} />
      {months.map((month) => {
        const startsEarlier = month.days[0]?.date === earlierFrom;
        return (
          <Fragment key={monthKey(month)}>
            {startsEarlier ? <Earlier as="p" /> : null}
            <MonthSection
              month={month}
              today={today}
              earlierFrom={startsEarlier ? null : earlierFrom}
              resolvedLinks={resolvedLinks}
            />
          </Fragment>
        );
      })}
      {next ? (
        <LoadEarlier next={next} onLoad={onLoadEarlier} />
      ) : empty ? null : (
        <p className="py-4 text-center text-sm text-sourdine" data-testid="timeline-start">
          {t("memories.timeline.start")}
        </p>
      )}
    </div>
  );
}
