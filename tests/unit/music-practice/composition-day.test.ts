import { describe, expect, it } from "vitest";

import {
  addDays,
  compositionDayKey,
  daysBetween,
} from "@/domain/music-practice/composition-day";
import { MIDNIGHT_SESSION, PARIS_DAY_CASES } from "./fixtures";

describe("compositionDayKey (Europe/Paris, research R6)", () => {
  for (const { label, instant, day } of PARIS_DAY_CASES) {
    it(`${label} → ${day}`, () => {
      expect(compositionDayKey(instant)).toBe(day);
      expect(compositionDayKey(Date.parse(instant))).toBe(day);
      expect(compositionDayKey(new Date(instant))).toBe(day);
    });
  }

  it("a session from 23:40 to 00:50 keeps its start day", () => {
    expect(compositionDayKey(MIDNIGHT_SESSION.startedAt)).toBe(MIDNIGHT_SESSION.date);
    expect(compositionDayKey(MIDNIGHT_SESSION.endedAt)).not.toBe(MIDNIGHT_SESSION.date);
  });
});

describe("day arithmetic", () => {
  it("counts whole calendar days, across a month and a clock change", () => {
    expect(daysBetween("2026-12-01", "2026-12-11")).toBe(10);
    expect(daysBetween("2026-12-11", "2026-12-01")).toBe(-10);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
  });

  it("adds days", () => {
    expect(addDays("2026-12-11", 30)).toBe("2027-01-10");
    expect(addDays("2026-12-11", -1)).toBe("2026-12-10");
    expect(addDays("2026-12-11", 365)).toBe("2027-12-11");
  });
});
