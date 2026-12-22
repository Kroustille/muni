"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { activitySquares } from "@/application/memories-growth/activity-squares";
import type { LifeLedger } from "@/application/memories-growth/life-ledger";
import { buildLifeThread } from "@/application/memories-growth/life-thread";
import { buildPeriodSummary } from "@/application/memories-growth/period-summary";
import { readPeriod, souvenirsHref } from "@/application/memories-growth/period-url";
import { monthKey, parseMonthKey } from "@/application/memories-growth/timeline";
import {
  ALL_TIMELINE_FILTER,
  isAllTimelineFilter,
  type TimelineFilter,
} from "@/application/memories-growth/timeline-filter";
import { isCurrentPeriod, periodHolding, resolvePeriodBounds } from "@/application/recap/period";
import { SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import { CarnetSection } from "@/components/hub/CarnetSection";
import { LookBackSection } from "@/components/hub/LookBackSection";
import { useTodayGreeting } from "@/components/today/use-today-greeting";
import { Button } from "@/components/ui/Button";
import { getTimelineUseCases } from "@/composition/client";
import type { RecapPeriod } from "@/domain/recap";
import { t } from "@/i18n";
import { ActivitySquares } from "./activity-squares";
import { HubEmptyState, HubPage } from "./hub-page";
import { TimelineFilters, TimelineJumpSheet } from "./timeline-filters";
import { TimelinePeriodBar } from "./timeline-period-bar";
import { TimelineLoading } from "./timeline-shell";
import { TimelineSummary } from "./timeline-summary";
import { TimelineThread } from "./timeline-thread";
import { useLifeLedger } from "./use-life-ledger";
import { useReadingPlace } from "./use-reading-place";
import { useSquaresWindow } from "./use-squares-window";

type SetFilter = (next: TimelineFilter) => void;

/** The chips' choice, remembered on this device; null while it is read. */
function useTimelineFilter(): [TimelineFilter | null, SetFilter] {
  const [filter, setFilter] = useState<TimelineFilter | null>(null);

  useEffect(() => {
    let cancelled = false;
    getTimelineUseCases()
      .then((useCases) => useCases.loadFilter())
      .catch(() => ALL_TIMELINE_FILTER)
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

  return [filter, changeFilter];
}

function scrollToTop(element: HTMLElement | null) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
}

/** Everything the page derives from the ledger: a change of period or filter reads nothing. */
function Life({
  ledger,
  filter,
  onFilter,
}: {
  ledger: LifeLedger;
  filter: TimelineFilter;
  onFilter: (next: TimelineFilter) => void;
}) {
  const { today, counts } = ledger;
  // What the owner chose. « This week » stays the same choice after midnight: the place read and
  // the months shown stay with it, though its dates change.
  const choice = useSearchParams().toString();
  const period = useMemo(() => readPeriod(new URLSearchParams(choice), today), [choice, today]);
  const bounds = useMemo(() => resolvePeriodBounds(period), [period]);

  const shownDays = useSquaresWindow();
  const squares = useMemo(
    () => activitySquares(counts, today, shownDays),
    [counts, today, shownDays],
  );
  const summary = useMemo(() => buildPeriodSummary(ledger, bounds), [ledger, bounds]);

  const [loaded, setLoaded] = useState({ choice, months: 1 });
  const monthCount = loaded.choice === choice ? loaded.months : 1;
  const thread = useMemo(
    () => buildLifeThread(ledger, { period: bounds, filter, monthCount }),
    [ledger, bounds, filter, monthCount],
  );
  const loadEarlier = useCallback(
    () => setLoaded((was) => ({ choice, months: (was.choice === choice ? was.months : 1) + 1 })),
    [choice],
  );
  function changeFilter(next: TimelineFilter) {
    setLoaded({ choice, months: 1 });
    onFilter(next);
  }

  const threadBox = useRef<HTMLDivElement>(null);
  useReadingPlace(threadBox, ledger);

  const periodBox = useRef<HTMLDivElement>(null);
  const showsPeriod = useRef(false);
  useLayoutEffect(() => {
    if (!showsPeriod.current) return;
    showsPeriod.current = false;
    scrollToTop(periodBox.current);
  }, [choice]);

  /** The period lives in the URL (D6): the native history asks nothing of the network. */
  function goTo(next: RecapPeriod): boolean {
    const href = souvenirsHref(next, today);
    if (href === souvenirsHref(period, today)) return false;
    window.history.pushState(null, "", href);
    return true;
  }
  /** On a phone the thread is below the squares: the day shows at the top of the screen (D15). */
  function openDay(day: string) {
    showsPeriod.current = goTo(periodHolding(day, "day"));
    if (!showsPeriod.current) scrollToTop(periodBox.current);
  }
  function backToToday() {
    goTo(periodHolding(today, "week"));
    // The button goes away: the focus stays with the period.
    periodBox.current?.focus({ preventScroll: true });
  }

  const [jumpOpen, setJumpOpen] = useState(false);
  const lastDay = bounds.endDate < today ? bounds.endDate : today;

  return (
    <>
      <ActivitySquares
        squares={squares}
        periodDay={period.granularity === "day" ? period.anchorDate : null}
        periodKey={choice}
        onOpenDay={openDay}
      />
      <div ref={periodBox} tabIndex={-1} className="scroll-mt-[calc(var(--safe-top)+0.75rem)]">
        <TimelinePeriodBar
          period={period}
          today={today}
          onChange={goTo}
          onOpenJump={() => setJumpOpen(true)}
          wayBack={
            isCurrentPeriod(period, today) ? null : (
              <Button
                variant="quiet"
                size="sm"
                className={period.granularity === "day" ? "-mt-2 self-center" : "ml-auto"}
                onClick={backToToday}
                data-testid="timeline-back-to-today"
              >
                {t("memories.timeline.jump.today")}
              </Button>
            )
          }
        />
      </div>
      <TimelineSummary summary={summary} today={today} filter={filter} onFilter={changeFilter} />
      <LookBackSection />
      <CarnetSection />
      <TimelineFilters filter={filter} onChange={changeFilter} />
      <div ref={threadBox}>
        <TimelineThread
          thread={thread}
          today={today}
          isAll={isAllTimelineFilter(filter)}
          onLoadEarlier={loadEarlier}
          onShowAll={() => changeFilter(ALL_TIMELINE_FILTER)}
        />
      </div>
      {jumpOpen ? (
        <TimelineJumpSheet
          open
          onClose={() => setJumpOpen(false)}
          current={parseMonthKey(lastDay)!}
          today={today}
          earliestDate={ledger.days.at(-1)?.date ?? null}
          onPick={(month) => {
            setJumpOpen(false);
            goTo(periodHolding(`${monthKey(month)}-01`, "month"));
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Fil de vie (015 US2, 027): one page for looking back. The squares of the last weeks, a period,
 * what it held, then every line of it and of what came before, newest first.
 */
export function TimelineView() {
  const { ledger, unreadable } = useLifeLedger(useTodayGreeting()?.dateKey ?? null);
  const [filter, changeFilter] = useTimelineFilter();

  function content() {
    const holdsNothing =
      ledger !== undefined && ledger.days.length === 0 && ledger.freeIdeas.length === 0;
    if (unreadable || holdsNothing) {
      return (
        <>
          {unreadable || ledger?.complete === false ? (
            // Never « new account » to someone whose data is there and cannot be read.
            <HubEmptyState
              messageKey="memories.timeline.unavailable"
              testId="memories-timeline-unavailable"
            >
              <Button variant="secondary" onClick={() => window.location.reload()}>
                {t("memories.timeline.retry")}
              </Button>
            </HubEmptyState>
          ) : (
            <HubEmptyState messageKey="memories.timeline.empty" testId="memories-timeline-empty" />
          )}
          <LookBackSection />
          <CarnetSection />
        </>
      );
    }
    if (ledger === undefined || filter === null) return <TimelineLoading />;
    return <Life ledger={ledger} filter={filter} onFilter={changeFilter} />;
  }

  return (
    <HubPage titleKey="memories.title" tabs={SOUVENIRS_TABS}>
      {content()}
    </HubPage>
  );
}
