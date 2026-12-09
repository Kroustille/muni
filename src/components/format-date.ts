import { formatCalendarDateFr } from "@/domain/date-format-fr";
import { localCalendarDate } from "@/domain/music-practice-dates";

/** Calendar date ("YYYY-MM-DD") as shown in lists: "8 nov.", or "8 nov. 2025" for another year. */
export function displayDate(dateKey: string): string {
  return formatCalendarDateFr(dateKey, localCalendarDate());
}
