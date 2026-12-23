import { compositionDayKey } from "@/domain/music-practice/composition-day";
import type { CompositionSession } from "@/domain/music-practice/composition-session";

import type { EditedSession, SessionPatch } from "../music-practice/composition-session";
import type { FieldEdit } from "./types";

/** What the sheet of a composition's session writes (028 FR-042), field by field. */
export type SessionFieldEdit = Extract<FieldEdit, { owner: { kind: "composition_session" } }>;

/** `change` may run twice: a pure function. */
export const sessionEdit = (
  id: string,
  change: (current: EditedSession) => SessionPatch,
): SessionFieldEdit => ({ owner: { kind: "composition_session", id }, change });

export type DurationParts = { hours: string; minutes: string };

export function splitDuration(minutes: number | null): DurationParts {
  if (minutes === null) return { hours: "", minutes: "" };
  return { hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60) };
}

/** Total minutes, or null when both fields are empty; NaN when either is not a whole number. */
export function joinDuration(parts: DurationParts): number | null {
  const hours = parts.hours.trim();
  const minutes = parts.minutes.trim();
  if (hours === "" && minutes === "") return null;
  const h = hours === "" ? 0 : Number(hours);
  const m = minutes === "" ? 0 : Number(minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return Number.NaN;
  return h * 60 + m;
}

/** The value of a `datetime-local` field for an instant, on this device's clock. */
export function localMinute(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** As typed: only what the owner touched. */
export type SessionTimingDraft = {
  /** « Début », of a session started by the timer. */
  start?: string;
  /** « Jour », of a session noted afterwards. */
  day?: string;
  duration?: DurationParts;
};

/**
 * « Début » (or « Jour ») and « Durée », written together (FR-016). What can't be read is given as
 * missing: the use case refuses the pair and says why.
 */
export function timingEdit(id: string, typed: SessionTimingDraft): SessionFieldEdit {
  return sessionEdit(id, (current) => ({
    ...(current.startedAt === null ? dayPatch(typed.day) : startPatch(typed.start, current)),
    ...(typed.duration === undefined ? {} : { durationMinutes: joinDuration(typed.duration) }),
  }));
}

const dayPatch = (day: string | undefined): SessionPatch =>
  day === undefined ? {} : { date: day };

function startPatch(typed: string | undefined, { startedAt }: EditedSession): SessionPatch {
  // The field has no seconds: the same minute is the same start (FR-005).
  if (typed === undefined || startedAt === null || typed === localMinute(startedAt)) return {};
  const instant = new Date(typed).getTime();
  if (Number.isNaN(instant)) return { startedAt: null };
  return { startedAt: new Date(instant).toISOString(), date: compositionDayKey(instant) };
}

/**
 * Each pair `values` touches, whole: another device may have changed the other half since. A
 * session still running then has no end to put back, whoever ended it meanwhile.
 */
export function wholeSessionGroups(
  before: CompositionSession,
  values: Readonly<Record<string, unknown>>,
): Partial<CompositionSession> {
  const { date, startedAt, endedAt, durationMinutes } = before;
  return {
    ...(startedAt !== null && ("startedAt" in values || "date" in values)
      ? { date, startedAt }
      : {}),
    ...(endedAt !== null && ("endedAt" in values || "durationMinutes" in values)
      ? { endedAt, durationMinutes }
      : {}),
  };
}
