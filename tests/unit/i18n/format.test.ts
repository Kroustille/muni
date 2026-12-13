import { describe, expect, it } from "vitest";

import {
  formatCalendarDateFr,
  formatClockTimeFr,
  formatDurationFr,
  formatDaysAgoFr,
  formatLongAgoFr,
  formatMonthYearFr,
  formatRelativeDayFr,
  formatTimestampDateFr,
  formatWeekdayDateFr,
  formatYearsAgoFr,
  yearsBetween,
} from "@/i18n/format";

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
  it("writes the month in full, lower case, with the year", () => {
    expect(formatMonthYearFr("2026-11")).toBe("novembre 2026");
    expect(formatMonthYearFr("2026-08-15")).toBe("août 2026");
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

describe("formatWeekdayDateFr", () => {
  it("names the weekday and the month in full", () => {
    expect(formatWeekdayDateFr("2026-12-09")).toBe("mercredi 9 décembre");
    expect(formatWeekdayDateFr("2026-11-01")).toBe("dimanche 1er novembre");
  });

  it("leaves invalid input untouched", () => {
    expect(formatWeekdayDateFr("2026-02-30")).toBe("2026-02-30");
  });
});

describe("formatRelativeDayFr", () => {
  it("says aujourd'hui and hier, then falls back to the short date", () => {
    expect(formatRelativeDayFr("2026-12-09", "2026-12-09")).toBe("aujourd'hui");
    expect(formatRelativeDayFr("2026-12-08", "2026-12-09")).toBe("hier");
    expect(formatRelativeDayFr("2026-12-31", "2027-01-01")).toBe("hier");
    expect(formatRelativeDayFr("2026-12-07", "2026-12-09")).toBe("7 déc.");
  });
});

describe("years ago", () => {
  it("counts whole years up to the anniversary", () => {
    expect(yearsBetween("2025-12-09", "2026-12-09")).toBe(1);
    expect(yearsBetween("2024-12-10", "2026-12-09")).toBe(1);
    expect(yearsBetween("2024-12-09", "2026-12-09")).toBe(2);
    expect(yearsBetween("2027-01-01", "2026-12-09")).toBe(0);
  });

  it("uses a real French plural", () => {
    expect(formatYearsAgoFr(1)).toBe("il y a 1 an");
    expect(formatYearsAgoFr(2)).toBe("il y a 2 ans");
  });
});

describe("formatDaysAgoFr", () => {
  const today = "2026-12-10";

  it("says aujourd'hui, hier, then counts the days within the week", () => {
    expect(formatDaysAgoFr("2026-12-10", today)).toBe("aujourd'hui");
    expect(formatDaysAgoFr("2026-12-09", today)).toBe("hier");
    expect(formatDaysAgoFr("2026-12-07", today)).toBe("il y a 3 jours");
    expect(formatDaysAgoFr("2026-12-04", today)).toBe("il y a 6 jours");
  });

  it("names the day once it is a week old or more", () => {
    expect(formatDaysAgoFr("2026-12-03", today)).toBe("le 3 déc.");
    expect(formatDaysAgoFr("2026-11-01", today)).toBe("le 1er nov.");
    expect(formatDaysAgoFr("2025-12-24", today)).toBe("le 24 déc. 2025");
  });

  it("counts across months and years without the host time zone", () => {
    expect(formatDaysAgoFr("2026-11-30", "2026-12-02")).toBe("il y a 2 jours");
    expect(formatDaysAgoFr("2025-12-31", "2026-01-01")).toBe("hier");
  });

  it("reads a day after today (another device's clock) as aujourd'hui", () => {
    expect(formatDaysAgoFr("2026-12-11", today)).toBe("aujourd'hui");
  });

  it("leaves anything that is not a calendar date untouched", () => {
    expect(formatDaysAgoFr("bientôt", today)).toBe("bientôt");
  });
});

describe("formatLongAgoFr (021 FR-039)", () => {
  const today = "2026-12-10";

  it("reads the first week like formatDaysAgoFr", () => {
    expect(formatLongAgoFr("2026-12-10", today)).toBe("aujourd'hui");
    expect(formatLongAgoFr("2026-12-09", today)).toBe("hier");
    expect(formatLongAgoFr("2026-12-04", today)).toBe("il y a 6 jours");
    expect(formatLongAgoFr("2026-12-12", today)).toBe("aujourd'hui");
  });

  it("counts whole weeks under one calendar month", () => {
    expect(formatLongAgoFr("2026-12-03", today)).toBe("il y a une semaine");
    expect(formatLongAgoFr("2026-11-19", today)).toBe("il y a 3 semaines");
    expect(formatLongAgoFr("2026-11-17", today)).toBe("il y a 3 semaines");
  });

  it("counts whole calendar months, then « il y a un mois »", () => {
    expect(formatLongAgoFr("2026-11-10", today)).toBe("il y a un mois");
    expect(formatLongAgoFr("2026-11-30", "2026-12-31")).toBe("il y a un mois");
    expect(formatLongAgoFr("2026-01-31", "2026-02-28")).toBe("il y a 4 semaines");
    expect(formatLongAgoFr("2026-01-31", "2026-03-02")).toBe("il y a un mois");
  });

  it("names months up to eleven", () => {
    expect(formatLongAgoFr("2026-07-01", today)).toBe("il y a 5 mois");
    expect(formatLongAgoFr("2026-01-11", today)).toBe("il y a 10 mois");
    expect(formatLongAgoFr("2025-12-11", today)).toBe("il y a 11 mois");
  });

  it("switches to years from twelve months", () => {
    expect(formatLongAgoFr("2025-12-10", today)).toBe("il y a 1 an");
    expect(formatLongAgoFr("2024-06-01", today)).toBe("il y a 2 ans");
  });

  it("handles a leap day", () => {
    expect(formatLongAgoFr("2024-02-29", "2025-02-28")).toBe("il y a 11 mois");
    expect(formatLongAgoFr("2024-02-29", "2025-03-01")).toBe("il y a 1 an");
    expect(formatLongAgoFr("2024-02-29", "2024-03-29")).toBe("il y a un mois");
  });

  it("leaves anything that is not a calendar date untouched", () => {
    expect(formatLongAgoFr("bientôt", today)).toBe("bientôt");
  });
});

describe("formatDurationFr (022 FR-037)", () => {
  it.each([
    [1, "1 min"],
    [45, "45 min"],
    [60, "1 h"],
    [65, "1 h 05"],
    [90, "1 h 30"],
    [120, "2 h"],
    [860, "14 h 20"],
    [720, "12 h"],
  ])("%i → %s", (minutes, label) => {
    expect(formatDurationFr(minutes)).toBe(label);
  });
});

describe("formatClockTimeFr (022, Europe/Paris)", () => {
  it.each([
    ["2026-12-10T20:10:00.000Z", "21 h 10"],
    ["2026-12-10T08:05:00.000Z", "9 h 05"],
    ["2026-12-10T23:40:00.000Z", "0 h 40"],
    ["2026-07-10T19:10:00.000Z", "21 h 10"],
  ])("%s → %s", (iso, label) => {
    expect(formatClockTimeFr(iso)).toBe(label);
  });
});
