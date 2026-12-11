/**
 * 021 resurfacing rule (contracts/resurfacing-rule.md, research R7): at most one open idea a
 * day on Aujourd'hui. Pure: no I/O, no clock, no `Intl`; the caller supplies the day keys.
 */

/** « A few weeks ago »: an idea can come back from 21 days old. */
export const MIN_AGE_DAYS = 21;
/** Ideas aged 21–90 days come first. */
export const PREFERRED_MAX_AGE_DAYS = 90;
/** A new idea at most every 3 days. */
export const RESURFACE_EVERY_DAYS = 3;
/** An idea shown waits 14 days before it can come back. */
export const REPEAT_GAP_DAYS = 14;
/** « Plus tard » keeps the idea asleep for 30 days. */
export const SNOOZE_DAYS = 30;

export type ResurfaceCandidate = {
  id: string;
  /** ISO instant (tie-breaks). */
  createdAt: string;
  /** `YYYY-MM-DD`: `createdAt`'s Europe/Paris day, computed by the caller. */
  notedOn: string;
  /** null reads as open. */
  status: "open" | "realized" | "archived" | null;
  deletedAt: string | null;
  resurfacedOn: string | null;
  snoozedUntil: string | null;
};

export type ResurfaceInput = {
  /** `YYYY-MM-DD`, Europe/Paris. */
  today: string;
  /** Every idea row on the device, deleted ones included. */
  ideas: readonly ResurfaceCandidate[];
};

export type ResurfaceDecision =
  | { kind: "show"; ideaId: string; claim: boolean; ageDays: number }
  | { kind: "none"; reason: "answered_today" | "resting" | "no_candidate" };

const DAY_MS = 86_400_000;

/** Calendar days from day key `from` to day key `to` (negative when `from` is later). */
function days(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Days since 1970-01-01 on UTC day numbers, so daylight-saving changes never matter. */
function dayNumber(key: string): number {
  const [year, month, date] = key.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date) / DAY_MS;
}

function visible(idea: ResurfaceCandidate, today: string): boolean {
  return (
    (idea.status === "open" || idea.status === null) &&
    idea.deletedAt === null &&
    (idea.snoozedUntil === null || idea.snoozedUntil <= today)
  );
}

/** Noted first, then the smaller id: the tie-break of rule 1 and of the last order key. */
function byCreation(a: ResurfaceCandidate, b: ResurfaceCandidate): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function show(idea: ResurfaceCandidate, today: string, claim: boolean): ResurfaceDecision {
  return { kind: "show", ideaId: idea.id, claim, ageDays: days(idea.notedOn, today) };
}

/** The idea Aujourd'hui shows today, if any, and whether this device must claim it. */
export function pickResurfacedIdea({ today, ideas }: ResurfaceInput): ResurfaceDecision {
  // 1. Today's idea, picked here or on another device: it stays while it is visible.
  const todays = ideas.filter((idea) => idea.resurfacedOn === today).sort(byCreation);
  const todaysIdea = todays[0];
  if (todaysIdea !== undefined) {
    return visible(todaysIdea, today)
      ? show(todaysIdea, today, false)
      : { kind: "none", reason: "answered_today" };
  }

  // 2. Rest: no new idea within 3 days of the last one (a date in the future counts too).
  const resting = ideas.some(
    (idea) => idea.resurfacedOn !== null && days(idea.resurfacedOn, today) < RESURFACE_EVERY_DAYS,
  );
  if (resting) return { kind: "none", reason: "resting" };

  // 3. Candidates.
  let candidates = ideas.filter(
    (idea) =>
      visible(idea, today) &&
      days(idea.notedOn, today) >= MIN_AGE_DAYS &&
      (idea.resurfacedOn === null || days(idea.resurfacedOn, today) >= REPEAT_GAP_DAYS),
  );
  if (candidates.length === 0) return { kind: "none", reason: "no_candidate" };

  // 4. Not twice in a row: the idea shown last steps aside when another one can come.
  const last = ideas
    .filter((idea) => idea.resurfacedOn !== null)
    .sort((a, b) => {
      if (a.resurfacedOn !== b.resurfacedOn) return a.resurfacedOn! > b.resurfacedOn! ? -1 : 1;
      return byCreation(a, b);
    })[0];
  if (last !== undefined && candidates.length > 1) {
    candidates = candidates.filter((idea) => idea.id !== last.id);
  }

  // 5. Order: the 21–90 day window first, never shown first, then shown longest ago, then noted
  // first, then the smaller id.
  const inWindow = (idea: ResurfaceCandidate) =>
    days(idea.notedOn, today) <= PREFERRED_MAX_AGE_DAYS ? 0 : 1;
  const sorted = [...candidates].sort((a, b) => {
    const group = inWindow(a) - inWindow(b);
    if (group !== 0) return group;
    if (a.resurfacedOn !== b.resurfacedOn) {
      if (a.resurfacedOn === null) return -1;
      if (b.resurfacedOn === null) return 1;
      return a.resurfacedOn < b.resurfacedOn ? -1 : 1;
    }
    return byCreation(a, b);
  });

  // 6. Pick, and claim it.
  return show(sorted[0]!, today, true);
}
