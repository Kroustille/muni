/**
 * French date labels for the interface (016): "8 nov.", "8 nov. 2025" outside the current year,
 * "1er mai", "Décembre 2026". Calendar dates ("YYYY-MM-DD") are formatted as-is, never shifted by
 * the host time zone.
 */

const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

const dayMonth = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayMonthYear = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("fr-FR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function utcDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date : null;
}

function withOrdinalFirst(format: Intl.DateTimeFormat, date: Date): string {
  return format
    .formatToParts(date)
    .map((part) => (part.type === "day" && part.value === "1" ? "1er" : part.value))
    .join("");
}

/** "2026-11-08" → "8 nov." when `todayKey` is in 2026, else "8 nov. 2026". */
export function formatCalendarDateFr(dateKey: string, todayKey: string): string {
  const match = CALENDAR_DATE.exec(dateKey);
  if (!match) return dateKey;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = utcDate(year, month, day);
  if (!date) return dateKey;
  const sameYear = todayKey.slice(0, 4) === match[1];
  return withOrdinalFirst(sameYear ? dayMonth : dayMonthYear, date);
}

/** "2026-12" or "2026-12-09" → "Décembre 2026". */
export function formatMonthYearFr(dateKey: string): string {
  const match = MONTH_KEY.exec(dateKey);
  if (!match) return dateKey;
  const date = utcDate(Number(match[1]), Number(match[2]), 1);
  if (!date) return dateKey;
  const label = monthYear.format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** ISO instant → its calendar day in `timeZone`, formatted like {@link formatCalendarDateFr}. */
export function formatTimestampDateFr(iso: string, todayKey: string, timeZone: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return iso;
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  return formatCalendarDateFr(dateKey, todayKey);
}
