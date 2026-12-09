import { describe, expect, it } from "vitest";

import {
  LONG_PRESS_MS,
  cancelsLongPress,
  clampSwipeOffset,
  isEdgeStart,
  swipeCommit,
  swipeIntent,
} from "@/components/rows/swipe-gesture";

const both = { right: true, left: true };

describe("swipeIntent", () => {
  it("waits until the finger moved 8 px", () => {
    expect(swipeIntent(5, 3)).toBe("pending");
    expect(swipeIntent(-7, 7)).toBe("pending");
  });

  it("goes horizontal only when |dx| > 1.5 × |dy|", () => {
    expect(swipeIntent(16, 10)).toBe("horizontal");
    expect(swipeIntent(-16, 10)).toBe("horizontal");
    expect(swipeIntent(15, 10)).toBe("vertical");
    expect(swipeIntent(2, 12)).toBe("vertical");
  });
});

describe("isEdgeStart", () => {
  it("leaves the 24 px screen edges to the system back gesture", () => {
    expect(isEdgeStart(10, 390)).toBe(true);
    expect(isEdgeStart(380, 390)).toBe(true);
    expect(isEdgeStart(24, 390)).toBe(false);
    expect(isEdgeStart(200, 390)).toBe(false);
  });
});

describe("cancelsLongPress", () => {
  it("cancels the 500 ms hold once the finger moves", () => {
    expect(LONG_PRESS_MS).toBe(500);
    expect(cancelsLongPress(3, 4)).toBe(false);
    expect(cancelsLongPress(0, 9)).toBe(true);
  });
});

describe("clampSwipeOffset", () => {
  it("follows the finger towards an available action", () => {
    expect(clampSwipeOffset(120, both)).toBe(120);
    expect(clampSwipeOffset(-80, both)).toBe(-80);
  });

  it("only gives a short rubber band where there is no action", () => {
    expect(clampSwipeOffset(120, { right: false, left: true })).toBe(12);
    expect(clampSwipeOffset(10, { right: false, left: true })).toBe(5);
    expect(clampSwipeOffset(-100, { right: true, left: false })).toBe(-12);
  });
});

describe("swipeCommit", () => {
  it("commits past 35 % of the row width", () => {
    expect(swipeCommit({ dx: 140, width: 390, durationMs: 800, available: both })).toBe("right");
    expect(swipeCommit({ dx: -137, width: 390, durationMs: 800, available: both })).toBe("left");
    expect(swipeCommit({ dx: 130, width: 390, durationMs: 800, available: both })).toBeNull();
  });

  it("commits a flick faster than 0.5 px/ms", () => {
    expect(swipeCommit({ dx: 60, width: 390, durationMs: 100, available: both })).toBe("right");
    expect(swipeCommit({ dx: 60, width: 390, durationMs: 200, available: both })).toBeNull();
  });

  it("ignores tiny jitters even when fast", () => {
    expect(swipeCommit({ dx: 20, width: 390, durationMs: 10, available: both })).toBeNull();
  });

  it("never commits towards a missing action or without movement", () => {
    expect(
      swipeCommit({ dx: 300, width: 390, durationMs: 100, available: { right: false, left: true } }),
    ).toBeNull();
    expect(swipeCommit({ dx: 0, width: 390, durationMs: 100, available: both })).toBeNull();
    expect(swipeCommit({ dx: 200, width: 0, durationMs: 0, available: both })).toBeNull();
  });
});
