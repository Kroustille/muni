import { describe, expect, it } from "vitest";

import { addDaysToDay, parisDayKey } from "@/domain/music-practice-dates";
import { PARIS_DAY_CASES } from "./fixtures";

/** 022 R6: music practice dates days in Europe/Paris, as Aujourd'hui and the récap do. */
describe("parisDayKey", () => {
  it.each(PARIS_DAY_CASES)("$label → $day", ({ instant, day }) => {
    expect(parisDayKey(new Date(instant))).toBe(day);
    expect(parisDayKey(Date.parse(instant))).toBe(day);
  });
});

describe("addDaysToDay", () => {
  it.each([
    ["2026-12-11", 1, "2026-12-12"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-03-28", 1, "2026-03-29"],
    ["2026-10-25", 1, "2026-10-26"],
    ["2026-01-01", -1, "2025-12-31"],
    ["2026-12-10", 365, "2027-12-10"],
  ] as const)("%s + %i → %s", (day, days, expected) => {
    expect(addDaysToDay(day, days)).toBe(expected);
  });
});
