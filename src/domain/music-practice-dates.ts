export function localCalendarDate(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function validateDateNotFuture(date: string, today: string): string | null {
  if (date > today) return "date cannot be in the future";
  return null;
}

/** Music practice dates its days in Europe/Paris, as Aujourd'hui and the récap do (022 R6). */
const MUSIC_PRACTICE_TIME_ZONE = "Europe/Paris";

const parisDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: MUSIC_PRACTICE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Europe/Paris calendar day (`YYYY-MM-DD`) of an instant, whatever the host's time zone. */
export function parisDayKey(instant: Date | number): string {
  return parisDayFormat.format(instant);
}

/** `day` (`YYYY-MM-DD`) moved by `days` calendar days. */
export function addDaysToDay(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + days)).toISOString().slice(0, 10);
}
