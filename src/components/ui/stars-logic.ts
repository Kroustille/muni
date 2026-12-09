export const STAR_VALUES = [1, 2, 3, 4, 5] as const;

export type StarState = { value: number; filled: boolean; pressed: boolean };

/** Stars up to the rating are filled; only the chosen star reports aria-pressed. */
export function starStates(rating: number | null): StarState[] {
  return STAR_VALUES.map((value) => ({
    value,
    filled: rating !== null && value <= rating,
    pressed: rating === value,
  }));
}

/** Tapping a star sets that rating; tapping the current rating again clears it. */
export function nextRating(current: number | null, tapped: number): number | null {
  return current === tapped ? null : tapped;
}
