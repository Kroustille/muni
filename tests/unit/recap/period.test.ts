import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  changeGranularity,
  defaultRecapPeriod,
  isCurrentPeriod,
  navigatePeriod,
  periodHolding,
  resolvePeriodBounds,
  setPeriodGranularity,
  stepPeriod,
} from "@/application/recap/period";
import { DEFAULT_RECAP_TIMEZONE, type RecapPeriod } from "@/domain/recap";

const GRANULARITIES = ["day", "week", "month", "year"] as const;

describe("recap period math", () => {
  const tz = "Europe/Paris";

  it("resolves ISO week Monday–Sunday", () => {
    const period = { granularity: "week" as const, anchorDate: "2026-10-28", timeZone: tz };
    const resolved = resolvePeriodBounds(period);
    expect(resolved.startDate).toBe("2026-10-26");
    expect(resolved.endDate).toBe("2026-11-01");
  });

  it("writes « 1er » in a label, as everywhere else", () => {
    const label = (granularity: "day" | "week", anchorDate: string) =>
      resolvePeriodBounds({ granularity, anchorDate, timeZone: tz }).labelFr;
    expect(label("day", "2026-06-01")).toBe("1er juin 2026");
    expect(label("day", "2026-06-11")).toBe("11 juin 2026");
    expect(label("week", "2026-06-03")).toBe("Semaine du 1er juin 2026");
  });

  it("resolves calendar month bounds", () => {
    const resolved = resolvePeriodBounds({
      granularity: "month",
      anchorDate: "2026-02-15",
      timeZone: tz,
    });
    expect(resolved.startDate).toBe("2026-02-01");
    expect(resolved.endDate).toBe("2026-02-28");
  });

  it("resolves single day", () => {
    const resolved = resolvePeriodBounds({
      granularity: "day",
      anchorDate: "2026-07-04",
      timeZone: tz,
    });
    expect(resolved.startDate).toBe("2026-07-04");
    expect(resolved.endDate).toBe("2026-07-04");
  });

  it("resolves calendar year", () => {
    const resolved = resolvePeriodBounds({
      granularity: "year",
      anchorDate: "2026-06-01",
      timeZone: tz,
    });
    expect(resolved.startDate).toBe("2026-01-01");
    expect(resolved.endDate).toBe("2026-12-31");
  });

  it("navigates prev/next week", () => {
    const start = defaultRecapPeriod(tz);
    const next = navigatePeriod({ ...start, anchorDate: "2026-10-01" }, "next");
    expect(next.anchorDate).toBe("2026-10-08");
    const prev = navigatePeriod(next, "prev");
    expect(prev.anchorDate).toBe("2026-10-01");
  });

  it("navigates daily bounds", () => {
    const day = { granularity: "day" as const, anchorDate: "2026-05-10", timeZone: tz };
    expect(navigatePeriod(day, "next").anchorDate).toBe("2026-05-11");
    expect(navigatePeriod(day, "prev").anchorDate).toBe("2026-05-09");
  });

  it("setPeriodGranularity anchors year on Jan 1", () => {
    const next = setPeriodGranularity("2026-08-12", "year", tz);
    expect(next.granularity).toBe("year");
    expect(next.anchorDate).toBe("2026-01-01");
  });

  it("addCalendarDays steps correctly", () => {
    expect(addCalendarDays("2026-01-01", 364)).toBe("2026-12-31");
  });
});

const today = "2026-12-22"; // a Tuesday

const bounds = (period: RecapPeriod | null) => {
  if (period === null) return null;
  const { granularity, startDate, endDate } = resolvePeriodBounds(period);
  return [granularity, startDate, endDate];
};

describe("periodHolding (027)", () => {
  it("gives the day, week, month or year that holds a day", () => {
    expect(bounds(periodHolding("2026-11-15", "day"))).toEqual(["day", "2026-11-15", "2026-11-15"]);
    expect(bounds(periodHolding("2026-11-15", "week"))).toEqual([
      "week",
      "2026-11-09",
      "2026-11-15",
    ]);
    expect(bounds(periodHolding("2026-11-15", "month"))).toEqual([
      "month",
      "2026-11-01",
      "2026-11-30",
    ]);
    expect(bounds(periodHolding("2026-11-15", "year"))).toEqual([
      "year",
      "2026-01-01",
      "2026-12-31",
    ]);
  });

  it("keeps the app's time zone", () => {
    expect(periodHolding("2026-11-15", "week").timeZone).toBe(DEFAULT_RECAP_TIMEZONE);
  });
});

describe("isCurrentPeriod (027)", () => {
  it("is true for the period holding today, its last day after today included", () => {
    for (const granularity of GRANULARITIES) {
      expect(isCurrentPeriod(periodHolding(today, granularity), today), granularity).toBe(true);
    }
    expect(isCurrentPeriod(periodHolding("2026-12-31", "month"), today)).toBe(true);
  });

  it("is false for a period before or after", () => {
    expect(isCurrentPeriod(periodHolding("2026-12-21", "day"), today)).toBe(false);
    expect(isCurrentPeriod(periodHolding("2026-12-20", "week"), today)).toBe(false);
    expect(isCurrentPeriod(periodHolding("2026-11-30", "month"), today)).toBe(false);
    expect(isCurrentPeriod(periodHolding("2027-01-01", "year"), today)).toBe(false);
  });
});

describe("changeGranularity (027 FR-014)", () => {
  it("keeps the place: the period holding the last day of the old one", () => {
    const year2025 = periodHolding("2025-03-10", "year");
    expect(bounds(changeGranularity(year2025, "month", today))).toEqual([
      "month",
      "2025-12-01",
      "2025-12-31",
    ]);
    const november = periodHolding("2026-11-15", "month");
    expect(bounds(changeGranularity(november, "day", today))).toEqual([
      "day",
      "2026-11-30",
      "2026-11-30",
    ]);
    expect(bounds(changeGranularity(november, "week", today))).toEqual([
      "week",
      "2026-11-30",
      "2026-12-06",
    ]);
  });

  it("follows the last day of a week across New Year", () => {
    const newYearWeek = periodHolding("2025-12-30", "week");
    expect(bounds(newYearWeek)).toEqual(["week", "2025-12-29", "2026-01-04"]);
    expect(bounds(changeGranularity(newYearWeek, "month", today))).toEqual([
      "month",
      "2026-01-01",
      "2026-01-31",
    ]);
    expect(bounds(changeGranularity(newYearWeek, "year", today))).toEqual([
      "year",
      "2026-01-01",
      "2026-12-31",
    ]);
  });

  it("never goes after today", () => {
    for (const from of GRANULARITIES) {
      for (const to of GRANULARITIES) {
        const changed = changeGranularity(periodHolding(today, from), to, today);
        expect(isCurrentPeriod(changed, today), `${from} → ${to}`).toBe(true);
      }
    }
    // This week ends in January, today is still in December.
    const week = periodHolding("2026-12-30", "week");
    expect(bounds(changeGranularity(week, "month", "2026-12-31"))).toEqual([
      "month",
      "2026-12-01",
      "2026-12-31",
    ]);
  });
});

describe("stepPeriod (027 FR-012)", () => {
  it("stops at the current period", () => {
    for (const granularity of GRANULARITIES) {
      const current = periodHolding(today, granularity);
      expect(stepPeriod(current, "next", today), granularity).toBeNull();
      const previous = stepPeriod(current, "prev", today)!;
      expect(isCurrentPeriod(previous, today), granularity).toBe(false);
      expect(bounds(stepPeriod(previous, "next", today)), granularity).toEqual(bounds(current));
    }
  });

  it("goes back month by month over 28 to 31 days, a leap year included, then forward again", () => {
    const start = periodHolding("2025-01-31", "month");
    const seen = [bounds(start)];
    let period = start;
    for (let i = 0; i < 13; i += 1) {
      period = stepPeriod(period, "prev", today)!;
      seen.push(bounds(period));
    }
    expect(seen.map((b) => b![2])).toEqual([
      "2025-01-31",
      "2024-12-31",
      "2024-11-30",
      "2024-10-31",
      "2024-09-30",
      "2024-08-31",
      "2024-07-31",
      "2024-06-30",
      "2024-05-31",
      "2024-04-30",
      "2024-03-31",
      "2024-02-29",
      "2024-01-31",
      "2023-12-31",
    ]);
    for (const expected of [...seen].reverse().slice(1)) {
      period = stepPeriod(period, "next", today)!;
      expect(bounds(period)).toEqual(expected);
    }
  });

  it("anchors on a real day when a year is left from 29 February", () => {
    const leap = periodHolding("2024-02-29", "year");
    for (const direction of ["prev", "next"] as const) {
      const { anchorDate } = stepPeriod(leap, direction, today)!;
      expect(addCalendarDays(anchorDate, 0), direction).toBe(anchorDate);
    }
    expect(bounds(stepPeriod(leap, "next", today))).toEqual(["year", "2025-01-01", "2025-12-31"]);
    expect(bounds(stepPeriod(leap, "prev", today))).toEqual(["year", "2023-01-01", "2023-12-31"]);
  });

  it("steps by day and by week across New Year", () => {
    const day = periodHolding("2026-01-01", "day");
    expect(bounds(stepPeriod(day, "prev", today))).toEqual(["day", "2025-12-31", "2025-12-31"]);
    const week = periodHolding("2026-01-01", "week");
    expect(bounds(stepPeriod(week, "prev", today))).toEqual(["week", "2025-12-22", "2025-12-28"]);
    expect(bounds(stepPeriod(week, "next", today))).toEqual(["week", "2026-01-05", "2026-01-11"]);
  });
});
