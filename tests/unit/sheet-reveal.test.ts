import { describe, expect, it } from "vitest";

import { revealDelta } from "@/components/ui/sheet-reveal";

/** The sheet body's scroll box once the keyboard shrank the sheet: 300…700 on screen. */
const BODY = { top: 300, bottom: 700 };

describe("revealDelta", () => {
  it("leaves a field that is already fully visible", () => {
    expect(revealDelta(BODY, { top: 400, bottom: 450 })).toBe(0);
  });

  it("scrolls down to a field the shrunk sheet pushed below its bottom edge", () => {
    expect(revealDelta(BODY, { top: 720, bottom: 770 })).toBe(78);
  });

  it("scrolls up to a field above the top edge", () => {
    expect(revealDelta(BODY, { top: 250, bottom: 300 })).toBe(-58);
  });

  it("shows the top of a field taller than the body (a long souvenir text)", () => {
    expect(revealDelta(BODY, { top: 500, bottom: 1100 })).toBe(192);
  });
});
