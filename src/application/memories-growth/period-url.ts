import { isCurrentPeriod, periodHolding, resolvePeriodBounds } from "@/application/recap/period";
import type { RecapPeriod, RecapPeriodGranularity } from "@/domain/recap";

/**
 * The period of the Fil de vie lives in its URL (027 FR-015): `?period=month&date=2026-11-30`.
 * `month=2026-03` is the older form, still read. No page reads them on the server: the service
 * worker ignores these names when it looks for a stored page (`src/app/sw-runtime-caching.ts`).
 */
export const THREAD_PARAMS = ["period", "date", "month"] as const;

function isGranularity(value: string): value is RecapPeriodGranularity {
  return value === "day" || value === "week" || value === "month" || value === "year";
}

/** "2026-02-28" is a day, "2026-02-31" and "2026-2-8" are not. */
function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** The period the parameters ask for, or null when they make no sense. */
function requestedPeriod(
  params: { get(name: string): string | null },
  today: string,
): RecapPeriod | null {
  const period = params.get("period");
  const date = params.get("date");
  const month = params.get("month");
  if (period === null && date === null && month !== null) {
    const firstDay = `${month}-01`;
    return isRealDay(firstDay) ? periodHolding(firstDay, "month") : null;
  }
  const granularity = period ?? "week";
  const day = date ?? today;
  return isGranularity(granularity) && isRealDay(day) ? periodHolding(day, granularity) : null;
}

/**
 * The period of a link to the Fil de vie. Without parameters, with a bad one, or for a period
 * that starts after today: this week. `month` counts only without `period` nor `date`.
 */
export function readPeriod(
  params: { get(name: string): string | null },
  today: string,
): RecapPeriod {
  const requested = requestedPeriod(params, today);
  return requested !== null && resolvePeriodBounds(requested).startDate <= today
    ? requested
    : periodHolding(today, "week");
}

/**
 * The link to a period (027 D7). This week needs no parameter and a current period no date, so
 * the link follows midnight; a past one is dated by its last day.
 */
export function souvenirsHref(period: RecapPeriod, today: string): string {
  const { granularity } = period;
  if (!isCurrentPeriod(period, today)) {
    return `/souvenirs?period=${granularity}&date=${resolvePeriodBounds(period).endDate}`;
  }
  return granularity === "week" ? "/souvenirs" : `/souvenirs?period=${granularity}`;
}
