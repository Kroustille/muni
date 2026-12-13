/**
 * The gentle-nudge cap on Aujourd'hui (022 FR-069, contracts/focus-and-stall-rules.md § Gentle-nudge
 * cap): the resurfaced idea (021), the resting composition (022) and the daily suggestions (014)
 * never show all three; at most two, in this order of precedence. A yielded nudge renders nothing
 * and writes nothing synced.
 */
export type GentleNudge = "idea_resurfacing" | "composition_stall" | "suggestion";

const PRECEDENCE: readonly GentleNudge[] = ["idea_resurfacing", "composition_stall", "suggestion"];
export const GENTLE_NUDGE_LIMIT = 2;

/** The nudges that show, in precedence order; at most two. */
export function selectGentleNudges(available: ReadonlySet<GentleNudge>): GentleNudge[] {
  return PRECEDENCE.filter((nudge) => available.has(nudge)).slice(0, GENTLE_NUDGE_LIMIT);
}
