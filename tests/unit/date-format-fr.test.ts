import { describe, expect, it } from "vitest";

import {
  formatCalendarDateFr,
  formatMonthYearFr,
  formatTimestampDateFr,
} from "@/domain/date-format-fr";

describe("formatCalendarDateFr", () => {
  const today = "2026-12-09";

  it("drops the year for dates of the current year", () => {
    expect(formatCalendarDateFr("2026-11-08", today)).toBe("8 nov.");
    expect(formatCalendarDateFr("2026-07-04", today)).toBe("4 juil.");
    expect(formatCalendarDateFr("2026-06-15", today)).toBe("15 juin");
  });

  it("keeps the year for other years", () => {
    expect(formatCalendarDateFr("2025-11-08", today)).toBe("8 nov. 2025");
    expect(formatCalendarDateFr("2027-02-28", today)).toBe("28 févr. 2027");
  });

  it("writes the first of the month as « 1er »", () => {
    expect(formatCalendarDateFr("2026-05-01", today)).toBe("1er mai");
    expect(formatCalendarDateFr("2024-11-01", today)).toBe("1er nov. 2024");
  });

  it("does not shift the day whatever the host time zone", () => {
    expect(formatCalendarDateFr("2026-12-31", today)).toBe("31 déc.");
    expect(formatCalendarDateFr("2026-01-01", today)).toBe("1er janv.");
  });

  it("leaves anything that is not a calendar date untouched", () => {
    expect(formatCalendarDateFr("", today)).toBe("");
    expect(formatCalendarDateFr("bientôt", today)).toBe("bientôt");
    expect(formatCalendarDateFr("2026-13-40", today)).toBe("2026-13-40");
  });
});

describe("formatMonthYearFr", () => {
  it("capitalises the month and keeps the year", () => {
    expect(formatMonthYearFr("2026-12")).toBe("Décembre 2026");
    expect(formatMonthYearFr("2026-08-15")).toBe("Août 2026");
  });

  it("leaves invalid input untouched", () => {
    expect(formatMonthYearFr("2026")).toBe("2026");
  });
});

describe("formatTimestampDateFr", () => {
  it("formats an instant on the calendar day of the given time zone", () => {
    expect(formatTimestampDateFr("2026-11-08T23:30:00.000Z", "2026-12-09", "Europe/Paris")).toBe(
      "9 nov.",
    );
    expect(formatTimestampDateFr("2026-11-08T23:30:00.000Z", "2026-12-09", "UTC")).toBe("8 nov.");
  });

  it("leaves invalid instants untouched", () => {
    expect(formatTimestampDateFr("pas une date", "2026-12-09", "UTC")).toBe("pas une date");
  });
});
