import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";

/** « Bonjour » from 05:00 to 17:59, « Bonsoir » otherwise (016 US7 scenario 1). */
export type GreetingPart = "morning" | "evening";

export type TodayGreeting = {
  /** Calendar day in the user's zone, `YYYY-MM-DD` (the long date is formatted by the UI). */
  dateKey: string;
  part: GreetingPart;
};

const MORNING_FROM_HOUR = 5;
const EVENING_FROM_HOUR = 18;

/** The day and the greeting for `nowMs`, read on the Europe/Paris clock unless told otherwise. */
export function greetingFor(
  nowMs: number,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): TodayGreeting {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(value("hour")) % 24;
  return {
    dateKey: `${value("year")}-${value("month")}-${value("day")}`,
    part: hour >= MORNING_FROM_HOUR && hour < EVENING_FROM_HOUR ? "morning" : "evening",
  };
}
