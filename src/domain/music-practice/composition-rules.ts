import { parseHlc } from "@/domain/clock";
import type { MusicComposition } from "@/domain/music-composition";
import { compositionDayKey, daysBetween } from "./composition-day";
import type { CompositionSessionView } from "./composition-session";
import { compositionState, stageRank } from "./composition-stage";

/**
 * Focus and stall rules (contracts/focus-and-stall-rules.md): pure functions of rows and a day,
 * no clock, no randomness, no device-local state.
 */

/** Automatic focus: activity within the last 21 days (days(A, D) ≤ 20). */
export const FOCUS_WINDOW_DAYS = 21;
/** Stall: days(A, D) ≥ 21. */
export const STALL_AFTER_DAYS = 21;
/** No new reminder within 7 days of the last one. */
export const STALL_REST_DAYS = 7;
/** « Plus tard ». */
export const STALL_SNOOZE_DAYS = 30;

/** The stamps that count as activity; never the pin, the stall fields or the deletion. */
const ACTIVITY_STAMPS = ["title", "status", "stage", "checklist", "nextObjective"] as const;

function stampDay(stamp: string | undefined): string | null {
  if (stamp === undefined) return null;
  try {
    return compositionDayKey(parseHlc(stamp).wallMs);
  } catch {
    return null;
  }
}

function latest(days: readonly (string | null)[]): string | null {
  let best: string | null = null;
  for (const day of days) if (day !== null && (best === null || day > best)) best = day;
  return best;
}

/** Live stored sessions and old notes of one composition. */
function liveSessionsOf(
  compositionId: string,
  sessions: readonly CompositionSessionView[],
): CompositionSessionView[] {
  return sessions.filter(
    (session) => session.compositionId === compositionId && session.deletedAt === null,
  );
}

/**
 * Live sessions grouped by composition, built once per decision: 200 compositions and 2 000
 * sessions stay one pass instead of one scan per composition (SC-014).
 */
function liveSessionsByComposition(
  sessions: readonly CompositionSessionView[],
): Map<string, CompositionSessionView[]> {
  const groups = new Map<string, CompositionSessionView[]>();
  for (const session of sessions) {
    if (session.deletedAt !== null) continue;
    const group = groups.get(session.compositionId);
    if (group === undefined) groups.set(session.compositionId, [session]);
    else group.push(session);
  }
  return groups;
}

/** The latest session day (old notes included) or `lastWorkedAt`: « Dernière séance ». */
export function lastSessionDay(
  composition: Pick<MusicComposition, "id" | "lastWorkedAt">,
  sessions: readonly CompositionSessionView[],
): string | null {
  return latest([
    composition.lastWorkedAt,
    ...liveSessionsOf(composition.id, sessions).map((session) => session.date),
  ]);
}

/** Last activity `A(c)`: sessions, `lastWorkedAt`, and the Paris day of five stamps. */
export function lastActivityDay(
  composition: Pick<MusicComposition, "id" | "lastWorkedAt" | "fieldsUpdatedAt">,
  sessions: readonly CompositionSessionView[],
): string | null {
  return latest([
    lastSessionDay(composition, sessions),
    ...ACTIVITY_STAMPS.map((field) => stampDay(composition.fieldsUpdatedAt[field])),
  ]);
}

/** The day the composition was added: its earliest stamp (creation writes several at once). */
export function addedDay(
  composition: Pick<MusicComposition, "fieldsUpdatedAt" | "startedAt">,
): string | null {
  let earliest: string | null = null;
  for (const stamp of Object.values(composition.fieldsUpdatedAt)) {
    const day = stampDay(stamp);
    if (day !== null && (earliest === null || day < earliest)) earliest = day;
  }
  return earliest ?? composition.startedAt;
}

/** French order on trimmed titles. */
export function compareTitlesFr(a: string, b: string): number {
  return a.trim().localeCompare(b.trim(), "fr", { sensitivity: "base" });
}

const byIdAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function isRunning(session: CompositionSessionView): boolean {
  return session.startedAt !== null && session.endedAt === null && session.deletedAt === null;
}

export type FocusDecision =
  | { kind: "running"; compositionId: string; sessionId: string }
  | { kind: "pinned"; compositionId: string }
  | { kind: "recent"; compositionId: string }
  | { kind: "none" };

export function pickFocusComposition(input: {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSessionView[];
}): FocusDecision {
  const live = input.compositions.filter((row) => row.deletedAt === null);
  const liveIds = new Set(live.map((row) => row.id));

  // F1: a running session of a live composition, the latest start first.
  const running = input.sessions
    .filter((session) => isRunning(session) && liveIds.has(session.compositionId))
    .sort((a, b) =>
      a.startedAt !== b.startedAt ? (a.startedAt! < b.startedAt! ? 1 : -1) : byIdAsc(b.id, a.id),
    );
  if (running[0] !== undefined) {
    return { kind: "running", compositionId: running[0].compositionId, sessionId: running[0].id };
  }

  const inProgress = live.filter((row) => compositionState(row).status === "in_progress");

  // F2: the latest pin of an « En cours » composition.
  const pinned = inProgress
    .filter((row) => row.focusPinnedAt !== null)
    .sort((a, b) =>
      a.focusPinnedAt !== b.focusPinnedAt
        ? a.focusPinnedAt! < b.focusPinnedAt!
          ? 1
          : -1
        : byIdAsc(a.id, b.id),
    );
  if (pinned[0] !== undefined) return { kind: "pinned", compositionId: pinned[0].id };

  // F3: started, active within the window.
  const groups = liveSessionsByComposition(input.sessions);
  const recent = inProgress
    .map((row) => {
      const own = groups.get(row.id) ?? [];
      return {
        row,
        state: compositionState(row, own.length > 0),
        activity: lastActivityDay(row, own),
      };
    })
    .filter(
      ({ state, activity }) =>
        state.started &&
        activity !== null &&
        daysBetween(activity, input.today) <= FOCUS_WINDOW_DAYS - 1,
    )
    .sort(
      (a, b) =>
        (a.activity! !== b.activity! ? (a.activity! < b.activity! ? 1 : -1) : 0) ||
        stageRank(b.state.stage) - stageRank(a.state.stage) ||
        compareTitlesFr(a.row.title, b.row.title) ||
        byIdAsc(a.row.id, b.row.id),
    );
  if (recent[0] !== undefined) return { kind: "recent", compositionId: recent[0].row.id };

  return { kind: "none" };
}

export type StallDecision =
  | { kind: "show"; compositionId: string; claim: boolean }
  | { kind: "none"; reason: "answered" | "resting" | "no_candidate" };

export function pickStallReminder(input: {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSessionView[];
  focusCompositionId: string | null;
}): StallDecision {
  const { today } = input;
  const activityOf = new Map<string, string | null>();
  const groups = liveSessionsByComposition(input.sessions);

  const eligible = (row: MusicComposition): boolean => {
    if (row.deletedAt !== null) return false; // E1
    const own = groups.get(row.id) ?? [];
    const state = compositionState(row, own.length > 0);
    if (state.status !== "in_progress") return false; // E2
    if (state.stage === "idea" || state.stage === "released") return false; // E3
    if (row.id === input.focusCompositionId || row.focusPinnedAt !== null) return false; // E4
    if (own.some(isRunning)) return false; // E5
    const activity = lastActivityDay(row, own);
    activityOf.set(row.id, activity);
    if (activity === null || daysBetween(activity, today) < STALL_AFTER_DAYS) return false; // E6
    if (row.stallSnoozedUntil !== null && row.stallSnoozedUntil > today) return false; // E7
    return true;
  };

  // S1: today's reminder already claimed (by any row, on any device).
  const claimedToday = input.compositions
    .filter((row) => row.stallRemindedOn === today)
    .sort((a, b) => byIdAsc(a.id, b.id));
  if (claimedToday[0] !== undefined) {
    return eligible(claimedToday[0])
      ? { kind: "show", compositionId: claimedToday[0].id, claim: false }
      : { kind: "none", reason: "answered" };
  }

  // S2: resting after the latest reminder (a future one included).
  const reminded = input.compositions
    .filter((row) => row.stallRemindedOn !== null)
    .sort((a, b) =>
      a.stallRemindedOn !== b.stallRemindedOn
        ? a.stallRemindedOn! < b.stallRemindedOn!
          ? 1
          : -1
        : byIdAsc(a.id, b.id),
    );
  const last = reminded[0];
  if (last !== undefined && daysBetween(last.stallRemindedOn!, today) < STALL_REST_DAYS) {
    return { kind: "none", reason: "resting" };
  }

  // S3
  let candidates = input.compositions.filter(eligible);
  if (candidates.length === 0) return { kind: "none", reason: "no_candidate" };

  // S4: never the one reminded last while another one waits.
  if (last !== undefined && candidates.length > 1) {
    candidates = candidates.filter((row) => row.id !== last.id);
  }

  // S5, S6
  const rankOf = (row: MusicComposition) => {
    const stage = compositionState(row).stage;
    return stage === null ? -1 : stageRank(stage);
  };
  candidates.sort(
    (a, b) =>
      rankOf(b) - rankOf(a) ||
      (activityOf.get(a.id)! !== activityOf.get(b.id)!
        ? activityOf.get(a.id)! < activityOf.get(b.id)!
          ? -1
          : 1
        : 0) ||
      compareTitlesFr(a.title, b.title) ||
      byIdAsc(a.id, b.id),
  );
  return { kind: "show", compositionId: candidates[0]!.id, claim: true };
}
