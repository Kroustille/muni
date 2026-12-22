"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import {
  ALL_TIMELINE_FILTER,
  isAllTimelineFilter,
  monthKey,
  parseMonthKey,
  type TimelineFilter,
  type TimelineMonth,
  type TimelineMonthKey,
} from "@/application/memories-growth/timeline";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { CarnetSection } from "@/components/hub/CarnetSection";
import { LookBackSection } from "@/components/hub/LookBackSection";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { getTimelineUseCases } from "@/composition/client";
import { t, tPlural } from "@/i18n";
import { formatMonthYearFr } from "@/i18n/format";
import { HubEmptyState, HubPage } from "./hub-page";
import { timelineDotColor, TimelineEntryCard } from "./timeline-entry";
import { TimelineFilters, TimelineJumpSheet } from "./timeline-filters";
import { timelineDayLabel, timelineEntryVisual, timelineMonthLabel } from "./timeline-format";
import { useResolvedLinks } from "./use-souvenirs";
import { useTimeline } from "./use-timeline";

/** The URL anchor `?month=YYYY-MM` (Récap « Moments forts » links here), never after today. */
function anchorFrom(param: string | null, today: string): TimelineMonthKey {
  const current = parseMonthKey(today)!;
  const requested = parseMonthKey(param);
  return requested && monthKey(requested) <= monthKey(current) ? requested : current;
}

function MonthSection({
  month,
  today,
  showWhenEmpty,
  resolvedLinks,
}: {
  month: TimelineMonth;
  today: string;
  showWhenEmpty: boolean;
  resolvedLinks: ReturnType<typeof useResolvedLinks>;
}) {
  const count = month.days.reduce((sum, day) => sum + day.entries.length, 0);
  if (count === 0 && !showWhenEmpty) return null;
  const key = monthKey(month);
  const label = timelineMonthLabel(month);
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
          {count > 0
            ? `${label.year} · ${tPlural("memories.timeline.monthCount", count)}`
            : label.year}
        </span>
      </h2>
      {count === 0 ? (
        <p className="text-sourdine" data-testid="timeline-month-empty">
          {t("memories.timeline.monthEmpty")}
        </p>
      ) : (
        <ol className="relative flex flex-col gap-5 pl-5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-0.5 before:rounded-full before:bg-trait">
          {month.days.map((day) => (
            <li
              key={day.date}
              className="flex flex-col gap-2"
              data-testid="timeline-day"
              data-date={day.date}
            >
              <h3 className="surtitre relative">
                <span
                  aria-hidden
                  className="absolute top-1/2 -left-[18px] size-2 -translate-y-1/2 rounded-full border-2 border-sourdine bg-brume"
                />
                {timelineDayLabel(day.date, today)}
              </h3>
              <ul className="flex flex-col gap-2">
                {day.entries.map((entry, index) => (
                  <li
                    key={`${entry.kind}-${index}-${"title" in entry ? entry.title : entry.achievement.title}`}
                    className="relative"
                    data-testid="timeline-entry"
                    data-kind={entry.kind}
                  >
                    <span
                      aria-hidden
                      className="absolute top-4 -left-[19px] size-2.5 rounded-full ring-[3px] ring-brume"
                      style={{
                        backgroundColor: timelineDotColor(timelineEntryVisual(entry).domain),
                      }}
                    />
                    <TimelineEntryCard entry={entry} resolvedLinks={resolvedLinks} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Loads the next month when the user nears the end; the button is the keyboard path. */
function LoadEarlier({
  next,
  loading,
  onLoad,
}: {
  next: TimelineMonthKey;
  loading: boolean;
  onLoad: () => void;
}) {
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
    <div ref={sentinel} className="flex justify-center py-2" aria-busy={loading}>
      <Button
        variant="quiet"
        onClick={onLoad}
        disabled={loading}
        data-testid="timeline-load-earlier"
      >
        {t("memories.timeline.loadEarlier", { month: formatMonthYearFr(key) })}
      </Button>
    </div>
  );
}

/**
 * Fil de vie (015 US2, `/souvenirs`): the user's life month by month, newest first — souvenirs
 * in their own words, mixed with what Muni already knows (books finished, films watched,
 * workouts, recipes, plants). Filter remembered on this device; `?month=YYYY-MM` jumps there.
 */
export function TimelineView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [today] = useState(() => souvenirCalendarDay());
  const param = searchParams.get("month");
  const anchorKey = monthKey(anchorFrom(param, today));
  const anchor = useMemo(() => parseMonthKey(anchorKey)!, [anchorKey]);
  const anchored = anchorKey !== today.slice(0, 7);
  const [filter, setFilter] = useState<TimelineFilter | null>(null);
  const [jumpOpen, setJumpOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getTimelineUseCases()
      .then((useCases) => useCases.loadFilter())
      .then((stored) => {
        if (!cancelled) setFilter(stored);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const changeFilter = useCallback((next: TimelineFilter) => {
    setFilter(next);
    void getTimelineUseCases().then((useCases) => useCases.saveFilter(next));
  }, []);

  const { months, next, loadingMore, loadMore } = useTimeline(anchor, filter);
  const links = useMemo(
    () =>
      (months ?? []).flatMap((month) =>
        month.days.flatMap((day) =>
          day.entries.flatMap((entry) => (entry.kind === "souvenir" ? entry.links : [])),
        ),
      ),
    [months],
  );
  const resolvedLinks = useResolvedLinks(links);

  const loaded = months !== undefined && filter !== null;
  const hasEntries = (months ?? []).some((month) => month.days.length > 0);
  const nothingYet =
    loaded && !hasEntries && next === null && !anchored && months[0]?.earliestDate === null;
  const earliestDate = months?.[0]?.earliestDate ?? null;

  const jumpButton = (
    <IconButton
      label={t("memories.timeline.jump.open")}
      icon={<CalendarDays className="size-6" strokeWidth={1.75} />}
      onClick={() => setJumpOpen(true)}
      data-testid="timeline-jump"
    />
  );

  return (
    <HubPage
      titleKey="memories.title"
      tabs={SOUVENIRS_TABS}
      action={loaded && !(nothingYet && isAllTimelineFilter(filter)) ? jumpButton : undefined}
    >
      <LookBackSection />
      <CarnetSection />
      {!loaded ? (
        <div aria-busy="true" className="min-h-40" />
      ) : nothingYet && isAllTimelineFilter(filter) ? (
        <HubEmptyState messageKey="memories.timeline.empty" testId="memories-timeline-empty" />
      ) : (
        <>
          <TimelineFilters filter={filter} onChange={changeFilter} />
          {anchored ? (
            <Link
              href="/souvenirs"
              className="self-start text-sm font-semibold text-plume hover:underline"
              data-testid="timeline-back-to-today"
            >
              {t("memories.timeline.jump.today")}
            </Link>
          ) : null}
          {nothingYet ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p role="status" className="text-sourdine" data-testid="timeline-filter-empty">
                {t("memories.timeline.filter.empty")}
              </p>
              <Button variant="secondary" onClick={() => changeFilter(ALL_TIMELINE_FILTER)}>
                {t("memories.timeline.filter.showAll")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-6" data-testid="timeline">
              {months.map((month, index) => (
                <MonthSection
                  key={monthKey(month)}
                  month={month}
                  today={today}
                  showWhenEmpty={index === 0 && anchored}
                  resolvedLinks={resolvedLinks}
                />
              ))}
              {next ? (
                <LoadEarlier next={next} loading={loadingMore} onLoad={loadMore} />
              ) : hasEntries ? (
                <p className="py-4 text-center text-sm text-sourdine" data-testid="timeline-start">
                  {t("memories.timeline.start")}
                </p>
              ) : null}
            </div>
          )}
        </>
      )}
      {jumpOpen ? (
        <TimelineJumpSheet
          open
          onClose={() => setJumpOpen(false)}
          current={anchor}
          today={today}
          earliestDate={earliestDate}
          onPick={(month) => {
            setJumpOpen(false);
            router.push(`/souvenirs?month=${monthKey(month)}`);
          }}
        />
      ) : null}
    </HubPage>
  );
}
