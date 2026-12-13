import { z } from "zod";

/**
 * « Je bloque » (research R14): five approaches in a fixed order, shown one at a time. Texts live
 * in `fr.json` under `musicPractice.approach.{id}`; « Faire une pause » proposes no objective.
 */
export const COMPOSITION_APPROACHES = [
  "loop_eight_bars",
  "reference_track",
  "other_element",
  "separate_sound_design",
  "take_break",
] as const;
export type CompositionApproach = (typeof COMPOSITION_APPROACHES)[number];

export const compositionApproachSchema = z.enum(COMPOSITION_APPROACHES);

/** Approaches that start nothing when tried. */
export const RESTING_APPROACHES: ReadonlySet<CompositionApproach> = new Set(["take_break"]);

type ApproachSession = {
  approach: CompositionApproach | null;
  date: string;
  startedAt: string | null;
  id: string;
  deletedAt: string | null;
  legacy?: boolean;
};

/** Latest first: by day, then start instant (none last), then id descending. */
function compareLatestFirst(a: ApproachSession, b: ApproachSession): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.startedAt !== b.startedAt) {
    if (a.startedAt === null) return 1;
    if (b.startedAt === null) return -1;
    return a.startedAt < b.startedAt ? 1 : -1;
  }
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/**
 * The approach the sheet shows first (contract § Approach order): the one after the approach of the
 * composition's latest live session that has one, wrapping; the first when none was tried.
 */
export function firstApproachIndex(sessions: readonly ApproachSession[]): number {
  const latest = sessions
    .filter((session) => session.deletedAt === null && session.approach !== null)
    .sort(compareLatestFirst)[0];
  if (latest === undefined) return 0;
  return nextApproachIndex(COMPOSITION_APPROACHES.indexOf(latest.approach!));
}

/** « Autre approche »: the next one, wrapping after the fifth. */
export function nextApproachIndex(index: number): number {
  return (index + 1) % COMPOSITION_APPROACHES.length;
}
