import { addCalendarDays } from "@/application/recap/period";
import type { RecapPeriodResolved } from "@/domain/recap";
import type { LifeLedger } from "./life-ledger";
import { parseMonthKey, type TimelineDay, type TimelineMonthKey } from "./timeline";
import { timelineEntryMatches, type TimelineFilter } from "./timeline-filter";

export type ThreadMonth = TimelineMonthKey & {
  days: readonly TimelineDay[];
  /** Its later days are all there: its number of lines is the month's. */
  whole: boolean;
};

/** What the Fil de vie shows below the filter chips (027 FR-020). */
export type LifeThread = {
  /** The first `monthCount` months with lines, newest first. */
  months: readonly ThreadMonth[];
  /** The month « Voir {mois} » adds; null at the start of the history. */
  next: TimelineMonthKey | null;
  /** The first day shown before the period: « Plus tôt » goes above it. */
  earlierFrom: string | null;
  /** Lines of the period the filter hides, réalisations and goals included. */
  hiddenInPeriod: number;
};

export type LifeThreadInput = {
  period: RecapPeriodResolved;
  filter: TimelineFilter;
  monthCount: number;
};

/** The thread from the period's last day into the past. Pure: a new period or filter reads nothing. */
export function buildLifeThread(
  ledger: LifeLedger,
  { period: { startDate, endDate }, filter, monthCount }: LifeThreadInput,
): LifeThread {
  const byMonth = new Map<string, TimelineDay[]>();
  let hiddenInPeriod = 0;
  for (const { date, entries } of ledger.days) {
    if (date > endDate) continue;
    const kept = entries.filter((entry) => timelineEntryMatches(entry, filter));
    if (date >= startDate) hiddenInPeriod += entries.length - kept.length;
    if (kept.length === 0) continue;
    const key = date.slice(0, 7);
    const days = byMonth.get(key) ?? [];
    days.push({ date, entries: kept });
    byMonth.set(key, days);
  }

  // Only the month the period ends in can miss later days; after today there are none to miss.
  const endMonth = endDate.slice(0, 7);
  const cutsItsMonth =
    endDate < ledger.today && addCalendarDays(endDate, 1).slice(0, 7) === endMonth;

  const keys = [...byMonth.keys()];
  const months = keys.slice(0, monthCount).map((key) => ({
    ...parseMonthKey(key)!,
    days: byMonth.get(key)!,
    whole: !(cutsItsMonth && key === endMonth),
  }));
  const earlier = months.flatMap(({ days }) => days).find(({ date }) => date < startDate);
  return {
    months,
    next: parseMonthKey(keys[monthCount]),
    earlierFrom: earlier?.date ?? null,
    hiddenInPeriod,
  };
}
