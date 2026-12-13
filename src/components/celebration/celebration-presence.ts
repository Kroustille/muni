import type { Celebration } from "@/application/celebrations/celebration";

export type CelebrationPresence = {
  /** What the toast renders, or null. */
  shown: Celebration | null;
  /** The shown celebration ended and is fading out. */
  leaving: boolean;
};

/**
 * What the celebration toast shows. While an undo toast or a sheet holds the bottom of the
 * screen it shows nothing at all: a celebration that arrived in the same moment never renders,
 * and one that steps aside comes back whole later, so neither fades out. Only a celebration
 * that ended (4 s, closed, undone) fades.
 */
export function celebrationPresence({
  current,
  last,
  blocked,
}: {
  /** The queue's visible celebration. */
  current: Celebration | null;
  /** The celebration shown before, kept for its fade-out. */
  last: Celebration | null;
  /** An undo toast or a sheet is open. */
  blocked: boolean;
}): CelebrationPresence {
  if (blocked) return { shown: null, leaving: false };
  if (current !== null) return { shown: current, leaving: false };
  return { shown: last, leaving: last !== null };
}
