import { describe, expect, it } from "vitest";

import { readPeriod, souvenirsHref, THREAD_PARAMS } from "@/application/memories-growth/period-url";
import { addCalendarDays, periodHolding, resolvePeriodBounds } from "@/application/recap/period";
import type { RecapPeriod } from "@/domain/recap";

const today = "2026-12-22"; // a Tuesday

const read = (query: string, day = today) => readPeriod(new URLSearchParams(query), day);
const bounds = (period: RecapPeriod) => {
  const { granularity, startDate, endDate } = resolvePeriodBounds(period);
  return `${granularity} ${startDate} ${endDate}`;
};
const THIS_WEEK = "week 2026-12-21 2026-12-27";

describe("readPeriod (027 FR-003, FR-015)", () => {
  it.each([
    ["", THIS_WEEK],
    ["period=week", THIS_WEEK],
    ["period=day", "day 2026-12-22 2026-12-22"],
    ["period=month", "month 2026-12-01 2026-12-31"],
    ["period=year", "year 2026-01-01 2026-12-31"],
    ["period=month&date=2026-11-15", "month 2026-11-01 2026-11-30"],
    ["period=day&date=2026-11-15", "day 2026-11-15 2026-11-15"],
    ["period=year&date=2024-02-29", "year 2024-01-01 2024-12-31"],
    ["date=2026-11-15", "week 2026-11-09 2026-11-15"],
    ["month=2026-03", "month 2026-03-01 2026-03-31"],
    ["month=2026-12", "month 2026-12-01 2026-12-31"],
    // `period` wins over `month`.
    ["period=year&month=2026-03", "year 2026-01-01 2026-12-31"],
    ["period=day&date=2026-11-15&month=2026-03", "day 2026-11-15 2026-11-15"],
    // The current period, seen from a later day of it.
    ["period=month&date=2026-12-31", "month 2026-12-01 2026-12-31"],
    ["period=week&date=2026-12-27", THIS_WEEK],
  ])("?%s → %s", (query, expected) => {
    expect(bounds(read(query))).toBe(expected);
  });

  it.each([
    "period=decade",
    "period=",
    "period=decade&date=2026-11-15",
    "period=month&date=2026-02-31",
    "period=year&date=2025-02-29",
    "period=month&date=2026-11",
    "period=month&date=",
    "date=hier",
    "date=0000-00-00",
    "month=2026-13",
    "month=2026-00",
    "month=mars",
    "month=2026-03-14",
    // After today.
    "period=day&date=2026-12-23",
    "date=2026-12-28",
    "period=month&date=2027-01-01",
    "period=year&date=2027-01-01",
    "month=2027-01",
    "month=2999-01",
  ])("?%s opens this week", (query) => {
    expect(bounds(read(query))).toBe(THIS_WEEK);
  });

  it("reads the week and year of today across New Year", () => {
    expect(bounds(read("", "2026-01-01"))).toBe("week 2025-12-29 2026-01-04");
    expect(bounds(read("period=year", "2026-01-01"))).toBe("year 2026-01-01 2026-12-31");
  });
});

describe("souvenirsHref (027 D7)", () => {
  it("needs no parameter for this week, and no date for the current period", () => {
    expect(souvenirsHref(periodHolding(today, "week"), today)).toBe("/souvenirs");
    expect(souvenirsHref(periodHolding("2026-12-27", "week"), today)).toBe("/souvenirs");
    expect(souvenirsHref(periodHolding(today, "month"), today)).toBe("/souvenirs?period=month");
    expect(souvenirsHref(periodHolding(today, "day"), today)).toBe("/souvenirs?period=day");
  });

  it("dates a past period by its last day", () => {
    expect(souvenirsHref(periodHolding("2026-11-15", "month"), today)).toBe(
      "/souvenirs?period=month&date=2026-11-30",
    );
    expect(souvenirsHref(periodHolding("2026-12-14", "week"), today)).toBe(
      "/souvenirs?period=week&date=2026-12-20",
    );
    // A year anchored on a day it does not have (29 February moved by a year).
    const year2025 = { ...periodHolding("2025-01-01", "year"), anchorDate: "2025-02-29" };
    expect(souvenirsHref(year2025, today)).toBe("/souvenirs?period=year&date=2025-12-31");
  });

  it("writes only the parameters the worker ignores", () => {
    const url = new URL(souvenirsHref(periodHolding("2025-06-01", "day"), today), "https://muni");
    for (const name of url.searchParams.keys()) expect(THREAD_PARAMS).toContain(name);
  });

  it("is read back as the same period, for every day of three years and every granularity", () => {
    // From a leap year to today, seen from ends of week, month and year too.
    for (const day of ["2026-12-22", "2026-12-31", "2026-03-01", "2026-01-01"]) {
      for (let date = "2024-01-01"; date <= day; date = addCalendarDays(date, 1)) {
        for (const granularity of ["day", "week", "month", "year"] as const) {
          const period = periodHolding(date, granularity);
          const href = souvenirsHref(period, day);
          const back = read(href.split("?")[1] ?? "", day);
          if (bounds(back) !== bounds(period)) {
            expect.fail(`${granularity} of ${date} seen on ${day}: ${href} → ${bounds(back)}`);
          }
        }
      }
    }
  });
});
