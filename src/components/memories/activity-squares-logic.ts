import { isoWeekdayFromCalendarDate } from "@/domain/fitness/adherence";

/**
 * Where each day of the squares sits, and which one a finger or an arrow reaches (027 FR-009,
 * FR-011, FR-026). A day is its index in the window, oldest first.
 */

/** Seven rows, Monday first; one column per week. */
const ROWS = 7;

/** Below this distance a touch is still a tap (or not yet a scroll). */
const SLIDE_START_PX = 8;

export type SquaresLayout = {
  /** Days in the window. */
  count: number;
  /** The row of the first day: the squares above it, in the first column, are padding. */
  firstRow: number;
  columns: number;
};

export type Point = { x: number; y: number };

/** The grid's own size, and the gap between two squares, in CSS pixels. */
export type SquaresBox = { width: number; height: number; gap: number };

export function squaresLayout(squares: readonly { day: string }[]): SquaresLayout {
  const first = squares[0];
  const firstRow = first ? isoWeekdayFromCalendarDate(first.day) - 1 : 0;
  return {
    count: squares.length,
    firstRow,
    columns: Math.ceil((firstRow + squares.length) / ROWS),
  };
}

export function squareCell(index: number, layout: SquaresLayout): { row: number; column: number } {
  const place = index + layout.firstRow;
  return { row: place % ROWS, column: Math.floor(place / ROWS) };
}

/**
 * The day nearest to `point` (from the grid's top left corner): the whole grid is one target,
 * gaps, padding and edges included.
 */
export function squareAt(point: Point, box: SquaresBox, layout: SquaresLayout): number {
  const across = (box.width + box.gap) / layout.columns;
  const down = (box.height + box.gap) / ROWS;
  let nearest = 0;
  let shortest = Infinity;
  for (let index = 0; index < layout.count; index += 1) {
    const { row, column } = squareCell(index, layout);
    const distance = Math.hypot(
      point.x - (column * across + (across - box.gap) / 2),
      point.y - (row * down + (down - box.gap) / 2),
    );
    if (distance < shortest) {
      shortest = distance;
      nearest = index;
    }
  }
  return nearest;
}

/**
 * The day a key moves to: ←/→ a week, ↑/↓ a day, Home/End the ends. It stays in place where the
 * window stops. Null for a key that doesn't move.
 */
export function squareAfterKey(index: number, key: string, count: number): number | null {
  const steps: Record<string, number> = {
    ArrowLeft: -ROWS,
    ArrowRight: ROWS,
    ArrowUp: -1,
    ArrowDown: 1,
    Home: -index,
    End: count - 1 - index,
  };
  const step = steps[key];
  if (step === undefined) return null;
  const next = index + step;
  return next >= 0 && next < count ? next : index;
}

/** Whether a touch that went from `from` to `to` slides along the weeks rather than scrolls. */
export function isHorizontalSlide(from: Point, to: Point): boolean {
  const across = Math.abs(to.x - from.x);
  return across >= SLIDE_START_PX && across > Math.abs(to.y - from.y);
}

/** The day selected, and the period it was selected in. */
export type SquaresSelection = {
  day: string | null;
  periodDay: string | null;
  periodKey: string | undefined;
};

/** Another period selects its own day, or none; the same one keeps the owner's choice. */
export function selectionInPeriod(
  selection: SquaresSelection,
  periodDay: string | null,
  periodKey?: string,
): SquaresSelection {
  return selection.periodDay === periodDay && selection.periodKey === periodKey
    ? selection
    : { day: periodDay, periodDay, periodKey };
}
