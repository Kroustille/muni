import { addCalendarDays } from "@/application/recap/period";

/**
 * The squares of the Fil de vie (027 FR-008, FR-009): one square per day, one colour, in four
 * shades by the day's number of activities. Pure: `counts` comes from the life ledger.
 */

/** 0 is a day without activity; 1 to 4 go from few activities to many. */
export type SquareShade = 0 | 1 | 2 | 3 | 4;

/** The last 12 weeks on a phone, the last 12 months above. */
export type SquaresWindow = 84 | 365;

export type ActivitySquare = { day: string; count: number; shade: SquareShade };

/** Under this number, the busiest day isn't given the deepest shade: a quiet period stays pale. */
const LOWEST_MAXIMUM = 4;

/** The shade of a day with `count` activities, when the busiest day shown has `busiest`. */
export function squareShade(count: number, busiest: number): SquareShade {
  if (count <= 0) return 0;
  const shade = Math.ceil((count * 4) / Math.max(LOWEST_MAXIMUM, busiest));
  return Math.min(4, shade) as SquareShade;
}

/** One square per day of the window, oldest first, ending today. */
export function activitySquares(
  counts: ReadonlyMap<string, number>,
  today: string,
  window: SquaresWindow,
): ActivitySquare[] {
  const days = Array.from({ length: window }, (_, i) => {
    const day = addCalendarDays(today, i - window + 1);
    return { day, count: counts.get(day) ?? 0 };
  });
  const busiest = Math.max(...days.map(({ count }) => count));
  return days.map(({ day, count }) => ({ day, count, shade: squareShade(count, busiest) }));
}
