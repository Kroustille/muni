import { addDaysToDay, parisDayKey } from "@/domain/music-practice-dates";

/**
 * Every 022 day key is a Europe/Paris calendar day (`YYYY-MM-DD`), as on Aujourd'hui and in the
 * récap (research R6): a session belongs to the Paris day its timer started.
 */
export function compositionDayKey(instant: Date | number | string): string {
  return parisDayKey(typeof instant === "string" ? Date.parse(instant) : instant);
}

function dayMs(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year!, month! - 1, date!);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayMs(to) - dayMs(from)) / 86_400_000);
}

/** `day` moved by `days` calendar days. */
export function addDays(day: string, days: number): string {
  return addDaysToDay(day, days);
}
