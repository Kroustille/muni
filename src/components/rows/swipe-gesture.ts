/**
 * Swipe and long-press rules for list rows (016 research R8). Pure functions so the thresholds
 * are unit-tested; ListRow wires them to Pointer Events.
 */

/** Movement before deciding whether the finger goes sideways or scrolls. */
export const SWIPE_INTENT_PX = 8;
/** Horizontal wins only when |dx| > 1.5 × |dy|; otherwise the page scrolls. */
export const SWIPE_DIRECTION_RATIO = 1.5;
/** Share of the row width that commits the action on release. */
export const SWIPE_COMMIT_RATIO = 0.35;
/** A flick faster than this (px/ms) commits even when short. */
export const SWIPE_COMMIT_VELOCITY = 0.5;
/** A flick still needs this much travel, so a tap with jitter never commits. */
export const SWIPE_MIN_FLICK_PX = 32;
/** Touches starting this close to a screen edge belong to the OS back gesture. */
export const SWIPE_EDGE_GUARD_PX = 24;
/** Hold time that opens the action sheet. */
export const LONG_PRESS_MS = 500;
/** How far a row moves past its limit when there is no action that way. */
const RUBBER_BAND_PX = 24;

export type SwipeIntent = "pending" | "horizontal" | "vertical";
export type SwipeDirection = "right" | "left";

export function swipeIntent(dx: number, dy: number): SwipeIntent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_INTENT_PX && ay < SWIPE_INTENT_PX) return "pending";
  return ax > SWIPE_DIRECTION_RATIO * ay ? "horizontal" : "vertical";
}

/** Whether a touch starting at `x` is inside the edge zone left to the system back gesture. */
export function isEdgeStart(x: number, viewportWidth: number): boolean {
  return x < SWIPE_EDGE_GUARD_PX || x > viewportWidth - SWIPE_EDGE_GUARD_PX;
}

/** Whether a press moved too far to still count as a long-press. */
export function cancelsLongPress(dx: number, dy: number): boolean {
  return Math.abs(dx) >= SWIPE_INTENT_PX || Math.abs(dy) >= SWIPE_INTENT_PX;
}

export type SwipeAvailability = { right: boolean; left: boolean };

/** Offset to draw while dragging: free towards an action, a short rubber band otherwise. */
export function clampSwipeOffset(dx: number, available: SwipeAvailability): number {
  if (dx > 0 && !available.right) return Math.min(dx, RUBBER_BAND_PX) / 2;
  if (dx < 0 && !available.left) return Math.max(dx, -RUBBER_BAND_PX) / 2;
  return dx;
}

/** Action committed on release, if any: far enough (35 % of the row) or a fast flick. */
export function swipeCommit(input: {
  dx: number;
  width: number;
  durationMs: number;
  available: SwipeAvailability;
}): SwipeDirection | null {
  const { dx, width, durationMs, available } = input;
  if (dx === 0) return null;
  const direction: SwipeDirection = dx > 0 ? "right" : "left";
  if (!available[direction]) return null;
  const distance = Math.abs(dx);
  const farEnough = width > 0 && distance >= width * SWIPE_COMMIT_RATIO;
  const velocity = durationMs > 0 ? distance / durationMs : 0;
  const flick = distance >= SWIPE_MIN_FLICK_PX && velocity > SWIPE_COMMIT_VELOCITY;
  return farEnough || flick ? direction : null;
}
