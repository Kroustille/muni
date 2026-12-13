export const STAR_VALUES = [1, 2, 3, 4, 5] as const;

const MIN_STAR = STAR_VALUES[0];
const MAX_STAR = STAR_VALUES[STAR_VALUES.length - 1]!;

export type StarState = { value: number; filled: boolean; checked: boolean; tabbable: boolean };

/**
 * Stars up to the rating are filled; the chosen star is the checked radio. One radio stays in
 * the tab order (ARIA radio group): the checked one, else the first.
 */
export function starStates(rating: number | null): StarState[] {
  return STAR_VALUES.map((value) => ({
    value,
    filled: rating !== null && value <= rating,
    checked: rating === value,
    tabbable: rating === null ? value === MIN_STAR : rating === value,
  }));
}

/** Tapping a star sets that rating; tapping the current rating again clears it. */
export function nextRating(current: number | null, tapped: number): number | null {
  return current === tapped ? null : tapped;
}

/**
 * Rating a key moves the radio group to (arrows, Home, End; no wrap-around, R15), or null for
 * keys the group leaves alone.
 */
export function starKeyValue(current: number | null, key: string): number | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return current === null ? MIN_STAR : Math.min(MAX_STAR, current + 1);
    case "ArrowLeft":
    case "ArrowDown":
      return current === null ? MIN_STAR : Math.max(MIN_STAR, current - 1);
    case "Home":
      return MIN_STAR;
    case "End":
      return MAX_STAR;
    default:
      return null;
  }
}
