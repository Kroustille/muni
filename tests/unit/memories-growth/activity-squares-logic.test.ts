import { describe, expect, it } from "vitest";

import { activitySquares } from "@/application/memories-growth/activity-squares";
import {
  isHorizontalSlide,
  selectionInPeriod,
  squareAfterKey,
  squareAt,
  squareCell,
  squaresLayout,
  type SquaresLayout,
} from "@/components/memories/activity-squares-logic";

/** 027 FR-009, FR-011, FR-026: where each day sits, which one a finger or an arrow reaches. */

const layoutOf = (today: string, window: 84 | 365 = 84) =>
  squaresLayout(activitySquares(new Map(), today, window));

describe("squaresLayout: seven rows, one column per week", () => {
  it.each([
    // 84 days ending on a Sunday are twelve whole weeks.
    ["2026-12-20", 84, { count: 84, firstRow: 0, columns: 12 }],
    // Tuesday: the first week starts on a Wednesday, the last one stops on Tuesday.
    ["2026-12-22", 84, { count: 84, firstRow: 2, columns: 13 }],
    ["2026-12-21", 84, { count: 84, firstRow: 1, columns: 13 }],
    ["2026-12-20", 365, { count: 365, firstRow: 6, columns: 53 }],
    ["2026-12-21", 365, { count: 365, firstRow: 0, columns: 53 }],
    ["2026-12-22", 365, { count: 365, firstRow: 1, columns: 53 }],
  ] as const)("ending on %s, %i days", (today, window, expected) => {
    expect(layoutOf(today, window)).toEqual(expected);
  });

  it("puts Monday on the first row and today in the last column", () => {
    const layout = layoutOf("2026-12-22");
    const cells = Array.from({ length: 84 }, (_, i) => squareCell(i, layout));
    expect(cells[0]).toEqual({ row: 2, column: 0 });
    expect(cells[4]).toEqual({ row: 6, column: 0 });
    expect(cells[5]).toEqual({ row: 0, column: 1 });
    expect(cells[83]).toEqual({ row: 1, column: 12 });
    expect(new Set(cells.map(({ row, column }) => `${row}/${column}`)).size).toBe(84);
  });
});

describe("squareAt: the nearest day of the window (FR-011)", () => {
  // 13 columns of 20 px cells with a 4 px gap: a pitch of 24 px.
  const layout = layoutOf("2026-12-22");
  const box = { width: 13 * 24 - 4, height: 7 * 24 - 4, gap: 4 };
  const at = (x: number, y: number) => squareAt({ x, y }, box, layout);
  const indexOf = (row: number, column: number) => column * 7 + row - layout.firstRow;

  it("finds every day from anywhere in its square", () => {
    for (let index = 0; index < layout.count; index += 1) {
      const { row, column } = squareCell(index, layout);
      const [left, top] = [column * 24, row * 24];
      expect(at(left + 10, top + 10)).toBe(index);
      expect(at(left + 0.5, top + 0.5)).toBe(index);
      expect(at(left + 19.5, top + 19.5)).toBe(index);
    }
  });

  it("gives a gap to the nearer square", () => {
    const x = 5 * 24 + 10;
    expect(at(x, 3 * 24 - 3)).toBe(indexOf(2, 5));
    expect(at(x, 3 * 24 - 1)).toBe(indexOf(3, 5));
    expect(at(5 * 24 - 3, 3 * 24 + 10)).toBe(indexOf(3, 4));
    expect(at(5 * 24 - 1, 3 * 24 + 10)).toBe(indexOf(3, 5));
  });

  it("stays in the window on the edges and past them", () => {
    expect(at(0, box.height)).toBe(indexOf(6, 0));
    expect(at(box.width, 0)).toBe(indexOf(0, 12));
    expect(at(-50, 3 * 24 + 10)).toBe(indexOf(3, 0));
    expect(at(6 * 24 + 10, -80)).toBe(indexOf(0, 6));
    expect(at(6 * 24 + 10, box.height + 80)).toBe(indexOf(6, 6));
  });

  it("gives a padding cell to the nearest day, never to nothing", () => {
    // Before the window: the first column starts on its third row.
    expect(at(10, 24 + 10)).toBe(0);
    expect(at(18, 10)).toBe(indexOf(0, 1));
    // After today: the last column stops on its second row.
    expect(at(12 * 24 + 10, 2 * 24 + 6)).toBe(83);
    expect(at(12 * 24 + 4, 6 * 24 + 10)).toBe(indexOf(6, 11));
    for (let x = -5; x <= box.width + 5; x += 3) {
      for (let y = -5; y <= box.height + 5; y += 3) {
        const index = at(x, y);
        expect(index >= 0 && index < layout.count).toBe(true);
      }
    }
  });

  it("works with the 53 narrow columns of a wide screen", () => {
    const wide: SquaresLayout = layoutOf("2026-12-22", 365);
    const wideBox = { width: 53 * 13 - 2, height: 7 * 13 - 2, gap: 2 };
    for (const index of [0, 6, 7, 180, 363, 364]) {
      const { row, column } = squareCell(index, wide);
      expect(squareAt({ x: column * 13 + 5, y: row * 13 + 5 }, wideBox, wide)).toBe(index);
    }
  });
});

describe("squareAfterKey: arrows, Home and End, inside the window (FR-026)", () => {
  it.each([
    ["ArrowLeft", 40, 33],
    ["ArrowRight", 40, 47],
    ["ArrowUp", 40, 39],
    ["ArrowDown", 40, 41],
    ["Home", 40, 0],
    ["End", 40, 83],
    // The next day of a Sunday is the Monday of the next column.
    ["ArrowDown", 4, 5],
  ])("%s from %i goes to %i", (key, from, to) => {
    expect(squareAfterKey(from, key, 84)).toBe(to);
  });

  it.each([
    ["ArrowLeft", 6],
    ["ArrowUp", 0],
    ["ArrowRight", 77],
    ["ArrowDown", 83],
    ["Home", 0],
    ["End", 83],
  ])("%s from %i has nowhere to go and stays", (key, from) => {
    expect(squareAfterKey(from, key, 84)).toBe(from);
  });

  it.each(["Enter", "Tab", " ", "a", "PageUp"])("leaves %j to its own meaning", (key) => {
    expect(squareAfterKey(40, key, 84)).toBeNull();
  });
});

describe("isHorizontalSlide: a slide selects, a scroll does not", () => {
  const from = { x: 100, y: 100 };
  it.each([
    ["a slide to the right", { x: 112, y: 103 }, true],
    ["a slide to the left", { x: 88, y: 97 }, true],
    ["a finger that trembles", { x: 104, y: 101 }, false],
    ["a scroll down", { x: 102, y: 140 }, false],
    ["a scroll that drifts", { x: 120, y: 160 }, false],
  ])("%s", (_, to, expected) => {
    expect(isHorizontalSlide(from, to)).toBe(expected);
  });
});

describe("selectionInPeriod: whose selection the squares show", () => {
  const picked = { day: "2026-12-19", periodDay: null, periodKey: "" };

  it("keeps the day picked while the period stays the same", () => {
    expect(selectionInPeriod(picked, null, "")).toBe(picked);
  });

  it("drops it for another week, though neither is a day", () => {
    expect(selectionInPeriod(picked, null, "period=month").day).toBeNull();
  });

  it("selects the day of a « Jour » period, then drops it with the period", () => {
    const day = selectionInPeriod(picked, "2026-12-19", "period=day&date=2026-12-19");
    expect(day.day).toBe("2026-12-19");
    expect(selectionInPeriod(day, null, "").day).toBeNull();
  });
});
