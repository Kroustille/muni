import { describe, expect, it } from "vitest";

import {
  isSettled,
  recordedToast,
  shownPressed,
  tapKey,
  type Tap,
} from "@/components/reading-days/use-read-today-logic";
import { BOOK_ID, OTHER_BOOK_ID } from "./fixtures";

/** 026 SC-001, US1: what « J'ai lu aujourd'hui » shows between the tap and the day's own data. */

const KEY = tapKey(BOOK_ID, "2026-12-22");
const tap = (over: Partial<Tap> = {}): Tap => ({ key: KEY, pressed: true, saved: false, ...over });

describe("« J'ai lu aujourd'hui » between the tap and the data", () => {
  it("shows the tap before the write, and the data without a tap", () => {
    expect(shownPressed(tap(), KEY, false)).toBe(true);
    expect(shownPressed(tap({ pressed: false }), KEY, true)).toBe(false);
    expect(shownPressed(null, KEY, true)).toBe(true);
    expect(shownPressed(null, KEY, false)).toBe(false);
  });

  it("is ready again for a new day, and never speaks for another book", () => {
    expect(shownPressed(tap({ saved: true }), tapKey(BOOK_ID, "2026-12-23"), false)).toBe(false);
    expect(shownPressed(tap(), tapKey(OTHER_BOOK_ID, "2026-12-22"), false)).toBe(false);
  });

  it("gives way to the data once written and read back, or once its day is over", () => {
    expect(isSettled(tap(), KEY, true)).toBe(false);
    expect(isSettled(tap({ saved: true }), KEY, false)).toBe(false);
    expect(isSettled(tap({ saved: true }), KEY, true)).toBe(true);
    expect(isSettled(tap({ pressed: false, saved: true }), KEY, false)).toBe(true);
    expect(isSettled(tap(), tapKey(BOOK_ID, "2026-12-23"), false)).toBe(true);
  });

  it("names the book, and says when it is now « en cours »", () => {
    expect(recordedToast("Dune", null)).toBe("Lecture notée pour « Dune ».");
    for (const previous of ["to_read", "paused"] as const) {
      expect(recordedToast("Dune", previous)).toBe("Lecture notée. « Dune » est en cours.");
    }
  });
});
