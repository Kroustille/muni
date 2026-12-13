/**
 * Drag-to-dismiss rules for the mobile sheet's grab handle (016 T1612, design spec § 8):
 * the panel follows the finger downwards and closes past a distance or on a quick flick.
 */

/** Share of the panel's height to drag before letting go closes it… */
const DISMISS_RATIO = 0.3;
/** …but a tall sheet never asks for more than this much travel. */
const DISMISS_MAX_DISTANCE = 160;
/** A flick this fast (px/ms, like row swipes) closes it after a short travel. */
const FLICK_VELOCITY = 0.5;
const FLICK_MIN_DISTANCE = 24;
/** Release speed is measured over the last moves only. */
const VELOCITY_WINDOW_MS = 100;

export type DragSample = { y: number; time: number };

/** How far the panel moves for a finger `dy` px below where it started: never upwards. */
export function sheetDragOffset(dy: number): number {
  return Math.max(0, dy);
}

export function shouldDismissSheet({
  dy,
  height,
  velocity,
}: {
  dy: number;
  height: number;
  velocity: number;
}): boolean {
  if (dy <= 0) return false;
  if (dy >= Math.min(height * DISMISS_RATIO, DISMISS_MAX_DISTANCE)) return true;
  return velocity >= FLICK_VELOCITY && dy >= FLICK_MIN_DISTANCE;
}

/** Downward speed (px/ms) between the last sample and the oldest one of the last 100 ms. */
export function releaseVelocity(samples: readonly DragSample[]): number {
  const last = samples.at(-1);
  if (last === undefined) return 0;
  const first =
    samples.find((sample) => last.time - sample.time <= VELOCITY_WINDOW_MS) ?? samples[0]!;
  const elapsed = last.time - first.time;
  return elapsed > 0 ? (last.y - first.y) / elapsed : 0;
}
