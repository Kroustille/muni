import { describe, expect, it } from "vitest";

import {
  activitySquares,
  squareShade,
  type SquareShade,
} from "@/application/memories-growth/activity-squares";

/** 027 FR-008, FR-009: the shade of a day, and the days the squares show. */

const TODAY = "2026-12-22";

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("squareShade (FR-008)", () => {
  it.each<[busiest: number, shade: SquareShade, from: number, to: number]>([
    [1, 1, 1, 1],
    [2, 1, 1, 1],
    [2, 2, 2, 2],
    [4, 1, 1, 1],
    [4, 2, 2, 2],
    [4, 3, 3, 3],
    [4, 4, 4, 4],
    [8, 1, 1, 2],
    [8, 2, 3, 4],
    [8, 3, 5, 6],
    [8, 4, 7, 8],
    [20, 1, 1, 5],
    [20, 2, 6, 10],
    [20, 3, 11, 15],
    [20, 4, 16, 20],
  ])("busiest day %i: shade %i from %i to %i activities", (busiest, shade, from, to) => {
    expect(range(from, to).map((count) => squareShade(count, busiest))).toEqual(
      range(from, to).map(() => shade),
    );
  });

  it.each([0, 1, 2, 4, 8, 20])("keeps a day without activity neutral (busiest day %i)", (max) => {
    expect(squareShade(0, max)).toBe(0);
  });

  it("gives every number one of the four shades, never paler than a smaller number", () => {
    for (const busiest of range(1, 40)) {
      const shades = range(1, busiest).map((count) => squareShade(count, busiest));
      expect(shades.every((shade) => shade >= 1 && shade <= 4)).toBe(true);
      expect(shades).toEqual([...shades].sort((a, b) => a - b));
      if (busiest >= 4) expect(shades.at(-1)).toBe(4);
    }
  });
});

describe("activitySquares (FR-009)", () => {
  it.each([
    [84, "2026-09-30"],
    [365, "2025-12-23"],
  ] as const)("shows the last %i days, ending today", (window, first) => {
    const squares = activitySquares(new Map(), TODAY, window);
    expect(squares).toHaveLength(window);
    expect(squares[0]!.day).toBe(first);
    expect(squares.at(-1)!.day).toBe(TODAY);
    expect(new Set(squares.map(({ day }) => day)).size).toBe(window);
    expect(squares.every(({ count, shade }) => count === 0 && shade === 0)).toBe(true);
  });

  it("gives each day its number, shaded by the busiest day shown", () => {
    const squares = activitySquares(
      new Map([
        ["2026-09-30", 1],
        ["2026-12-19", 8],
        ["2026-12-22", 3],
      ]),
      TODAY,
      84,
    );
    expect(squares.filter(({ count }) => count > 0)).toEqual([
      { day: "2026-09-30", count: 1, shade: 1 },
      { day: "2026-12-19", count: 8, shade: 4 },
      { day: "2026-12-22", count: 3, shade: 2 },
    ]);
  });

  it("ignores a busier day outside the window, on either side", () => {
    const counts = new Map([
      ["2026-09-29", 20],
      ["2026-12-20", 4],
      ["2026-12-23", 20],
    ]);
    const shown = (window: 84 | 365) =>
      activitySquares(counts, TODAY, window).find(({ day }) => day === "2026-12-20");
    expect(shown(84)).toEqual({ day: "2026-12-20", count: 4, shade: 4 });
    expect(shown(365)).toEqual({ day: "2026-12-20", count: 4, shade: 1 });
  });
});
