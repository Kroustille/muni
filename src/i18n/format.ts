import {
  isDefaultQuantity,
  lotsToBuy,
  stepQuantity,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import {
  UNIT_STEP_HUNDREDTHS,
  UNIT_SYMBOL,
  type QuantityUnit,
  type UnitFamily,
} from "@/domain/units";

import { frPluralCategory, t, tPlural } from "./index";

/**
 * French date labels for the interface (016, design spec § 10): « 8 nov. », « 8 nov. 2025 »
 * outside the current year, « 1er mai », « mercredi 9 décembre », « novembre 2026 »,
 * « aujourd'hui », « hier », « il y a 2 ans ». Calendar dates ("YYYY-MM-DD") are formatted as-is,
 * never shifted by the host time zone. Labels are lower case; capitalise at the start of a sentence.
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
const weekdayDayMonth = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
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

/** "2026-12" or "2026-12-09" → "décembre 2026". */
export function formatMonthYearFr(dateKey: string): string {
  const match = MONTH_KEY.exec(dateKey);
  if (!match) return dateKey;
  const date = utcDate(Number(match[1]), Number(match[2]), 1);
  return date ? monthYear.format(date) : dateKey;
}

const shortMonth = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const shortMonthYear = new Intl.DateTimeFormat("fr-FR", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-11-02" → "nov." when `todayKey` is in 2026, else "nov. 2026" (list row meta). */
export function formatMonthShortFr(dateKey: string, todayKey: string): string {
  const match = MONTH_KEY.exec(dateKey);
  if (!match) return dateKey;
  const date = utcDate(Number(match[1]), Number(match[2]), 1);
  if (!date) return dateKey;
  return (todayKey.slice(0, 4) === match[1] ? shortMonth : shortMonthYear).format(date);
}

/** "2026-12-09" → "mercredi 9 décembre" (« 1er » on the first of the month). */
export function formatWeekdayDateFr(dateKey: string): string {
  const match = CALENDAR_DATE.exec(dateKey);
  if (!match) return dateKey;
  const date = utcDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return date ? withOrdinalFirst(weekdayDayMonth, date) : dateKey;
}

/** « aujourd'hui », « hier », otherwise {@link formatCalendarDateFr}. */
export function formatRelativeDayFr(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return t("date.today");
  const today = CALENDAR_DATE.exec(todayKey);
  if (today) {
    const yesterday = new Date(
      Date.UTC(Number(today[1]), Number(today[2]) - 1, Number(today[3]) - 1),
    );
    if (yesterday.toISOString().slice(0, 10) === dateKey) return t("date.yesterday");
  }
  return formatCalendarDateFr(dateKey, todayKey);
}

/** Days from `dateKey` to `todayKey` (negative when `dateKey` is later), or null when invalid. */
function daysBetween(dateKey: string, todayKey: string): number | null {
  const [from, to] = [CALENDAR_DATE.exec(dateKey), CALENDAR_DATE.exec(todayKey)];
  if (!from || !to) return null;
  const fromDate = utcDate(Number(from[1]), Number(from[2]), Number(from[3]));
  const toDate = utcDate(Number(to[1]), Number(to[2]), Number(to[3]));
  if (!fromDate || !toDate) return null;
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000);
}

/**
 * When something last happened, to follow a verb (« Pratiqué … », « Dernière séance … »):
 * « aujourd'hui », « hier », « il y a 3 jours » within the week, then « le 3 déc. ».
 * A day after today (another device's clock) reads « aujourd'hui ».
 */
export function formatDaysAgoFr(dateKey: string, todayKey: string): string {
  const days = daysBetween(dateKey, todayKey);
  if (days === null) return dateKey;
  if (days <= 0) return t("date.today");
  if (days === 1) return t("date.yesterday");
  if (days < 7) return tPlural("date.daysAgo", days);
  return t("date.onDay", { date: formatCalendarDateFr(dateKey, todayKey) });
}

/** Whole years between a past calendar date and today, for « il y a 2 ans » (Ce jour-là). */
export function yearsBetween(dateKey: string, todayKey: string): number {
  const [from, to] = [CALENDAR_DATE.exec(dateKey), CALENDAR_DATE.exec(todayKey)];
  if (!from || !to) return 0;
  const years = Number(to[1]) - Number(from[1]);
  const beforeAnniversary = `${to[2]}-${to[3]}` < `${from[2]}-${from[3]}`;
  return Math.max(0, beforeAnniversary ? years - 1 : years);
}

/** 1 → « il y a 1 an », 2 → « il y a 2 ans ». */
export function formatYearsAgoFr(years: number): string {
  return tPlural("date.yearsAgo", years);
}

/** Whole calendar months from `from` to `to` (both `YYYY-MM-DD`, already validated). */
function wholeMonthsBetween(from: RegExpExecArray, to: RegExpExecArray): number {
  const months = (Number(to[1]) - Number(from[1])) * 12 + (Number(to[2]) - Number(from[2]));
  return Number(to[3]) < Number(from[3]) ? months - 1 : months;
}

/**
 * How long ago something was noted, in whole calendar units (021 FR-039, « Il y a un mois, tu
 * as noté… »): the first week like {@link formatDaysAgoFr}, then « il y a 3 semaines » under one
 * calendar month, « il y a un mois », « il y a 5 mois » up to eleven, then « il y a 1 an ».
 */
export function formatLongAgoFr(dateKey: string, todayKey: string): string {
  const days = daysBetween(dateKey, todayKey);
  if (days === null || days < 7) return formatDaysAgoFr(dateKey, todayKey);
  const months = wholeMonthsBetween(CALENDAR_DATE.exec(dateKey)!, CALENDAR_DATE.exec(todayKey)!);
  if (months < 1) return tPlural("date.weeksAgo", Math.floor(days / 7));
  if (months < 12) return tPlural("date.monthsAgo", months);
  return formatYearsAgoFr(yearsBetween(dateKey, todayKey));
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

/** Minutes as « 45 min », « 1 h », « 1 h 05 », « 14 h 20 » (022 FR-037). */
export function formatDurationFr(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  if (minutes < 60) return t("duration.minutes", { minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return t("duration.hours", { hours });
  return t("duration.hoursMinutes", {
    hours,
    minutes: String(rest).padStart(2, "0"),
  });
}

const parisClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
});

/** An instant as « 21 h 10 », « 9 h 05 », « 0 h 40 » on the Europe/Paris clock (022). */
export function formatClockTimeFr(iso: string, timeZone = "Europe/Paris"): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return iso;
  const format =
    timeZone === "Europe/Paris"
      ? parisClock
      : new Intl.DateTimeFormat("en-GB", {
          timeZone,
          hour: "numeric",
          minute: "2-digit",
          hourCycle: "h23",
        });
  const parts = format.formatToParts(instant);
  const hours = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minutes = parts.find((part) => part.type === "minute")?.value ?? "00";
  return t("time.clock", { hours, minutes });
}

/**
 * The fields of a catalog product (025 `GroceryProduct`, src/domain/shopping/grocery-catalog.ts)
 * that the spoken quantity reads: `forms[0]` / `forms[1]` are the singular / plural spellings.
 */
type GroceryProductLike = {
  id: string;
  forms: readonly string[];
  family: UnitFamily;
  lot?: number;
};

const quantityNumber = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** « 1,5 », « 1 500 »: a quantity's number as the interface shows it (grouped thousands). */
function quantityNumberFr(hundredths: number): string {
  return quantityNumber.format(hundredths / 100);
}

/** « 3 », « 0,5 L », « 1 500 g »: a number and its unit, whatever the number. */
function numberWithUnitFr(hundredths: number, unit: QuantityUnit): string {
  const number = quantityNumberFr(hundredths);
  return unit === "piece"
    ? number
    : t("shopping.quantity.value", { number, unit: UNIT_SYMBOL[unit] });
}

/**
 * A shopping quantity as a line shows it (025 FR-004): nothing at the default, a number alone
 * from 2 (« 3 »), every other unit even at 1 (« 1 L », « 1,5 L », « 1 500 g »).
 */
export function formatQuantityFr(q: ShoppingQuantity): string | null {
  return isDefaultQuantity(q) ? null : numberWithUnitFr(q.hundredths, q.unit);
}

function lotsFr(lots: number, lot: number): string {
  return tPlural("shopping.lots", lots, { size: lot });
}

/** The list row's quantity (FR-024): the lots to buy on a lot product (« 2 boîtes de 6 »). */
export function formatRowQuantityFr(q: ShoppingQuantity, lot: number | null): string | null {
  const lots = lotsToBuy(q, lot);
  return lots !== null && lot !== null ? lotsFr(lots, lot) : formatQuantityFr(q);
}

/**
 * The quantity a screen reader says (FR-024): units spelled out with real plurals
 * (« 2 kilogrammes », « 1,5 litre »), and on a lot product the exact count and the lots
 * (« 7 œufs, 2 boîtes de 6 »). Null at the default.
 */
export function spokenQuantityFr(
  q: ShoppingQuantity,
  product: GroceryProductLike | null,
): string | null {
  if (isDefaultQuantity(q)) return null;
  const count = quantityNumberFr(q.hundredths);
  if (q.unit !== "piece") {
    const key = `shopping.unit.spoken.${q.unit}_${frPluralCategory(q.hundredths / 100)}` as const;
    return t(key, { count });
  }
  const lot = product?.lot ?? null;
  const lots = lotsToBuy(q, lot);
  if (product === null || lot === null || lots === null) return count;
  const [singular, plural = singular] = product.forms;
  const noun = frPluralCategory(q.hundredths / 100) === "one" ? singular : plural;
  return t("shopping.lots.spoken", { count, noun, lots: lotsFr(lots, lot) });
}

/** A unit chip's label: « à la pièce », or the unit's symbol (« g », « L »). */
export function unitChipLabel(unit: QuantityUnit): string {
  return unit === "piece" ? t("shopping.unit.piece") : UNIT_SYMBOL[unit];
}

/**
 * The − / + button's name (FR-009, FR-026): the step of the current unit (« Ajouter 0,5 L »,
 * « Retirer 100 g »), or on a lot product counted by the piece the count it goes to
 * (« Passer à 12 »). Where no lot is left to go to, it names one whole lot (« Retirer 6 »).
 */
export function stepLabelFr(q: ShoppingQuantity, direction: 1 | -1, lot: number | null): string {
  const key = direction === 1 ? "shopping.quantity.more" : "shopping.quantity.less";
  if (lot !== null && q.unit === "piece") {
    const next = stepQuantity(q, direction, lot);
    if (next !== null)
      return t("shopping.quantity.lotStep", { count: quantityNumberFr(next.hundredths) });
    return t(key, { step: quantityNumberFr(lot * 100) });
  }
  return t(key, { step: numberWithUnitFr(UNIT_STEP_HUNDREDTHS[q.unit], q.unit) });
}
