import { describe, expect, it } from "vitest";

import {
  formatWeekDayInitial,
  formatWeekDayLabel,
  formatUpcomingDayFr,
} from "@/components/fitness/fitness-format";
import type { WeekDay } from "@/domain/fitness/adherence";

/** 019 FR-063, A7: the week strip's initials and cell labels, all through i18n. */

const TODAY = "2026-12-09";
const NBSP = / | /gu;
const plain = (text: string) => text.replace(NBSP, " ");

const cell = (calendarDate: string, counts: Partial<WeekDay> = {}): WeekDay => ({
  calendarDate,
  isoWeekday: 1,
  state: "none",
  done: 0,
  planned: 0,
  skipped: 0,
  ...counts,
});

describe("week strip initials", () => {
  it("reads L M M J V S D from Monday", () => {
    const week = ["07", "08", "09", "10", "11", "12", "13"].map((d) => `2026-12-${d}`);
    expect(week.map(formatWeekDayInitial).join(" ")).toBe("L M M J V S D");
  });
});

describe("week strip cell labels", () => {
  it("says what happened that day, with the weekday and the date", () => {
    expect(plain(formatWeekDayLabel(cell("2026-12-08", { state: "done", done: 1 }), TODAY))).toBe(
      "Mardi 8 déc. : 1 séance faite",
    );
    expect(
      plain(formatWeekDayLabel(cell("2026-12-10", { state: "planned", planned: 2 }), TODAY)),
    ).toBe("Jeudi 10 déc. : 2 séances prévues");
    expect(
      plain(formatWeekDayLabel(cell("2026-12-12", { state: "skipped", skipped: 1 }), TODAY)),
    ).toBe("Samedi 12 déc. : 1 séance passée");
  });

  it("lists every count of a busy day, and says when nothing is on", () => {
    expect(
      plain(
        formatWeekDayLabel(
          cell("2026-12-11", { state: "done", done: 2, planned: 1, skipped: 1 }),
          TODAY,
        ),
      ),
    ).toBe("Vendredi 11 déc. : 2 séances faites, 1 séance prévue, 1 séance passée");
    expect(plain(formatWeekDayLabel(cell("2026-12-07"), TODAY))).toBe(
      "Lundi 7 déc. : pas de séance",
    );
  });

  it("marks today", () => {
    expect(plain(formatWeekDayLabel(cell(TODAY), TODAY))).toBe(
      "Mercredi 9 déc., aujourd'hui : pas de séance",
    );
  });

  it("keeps the planned-day wording of « Prévu »", () => {
    expect(formatUpcomingDayFr(TODAY, TODAY)).toBe("Aujourd'hui");
    expect(formatUpcomingDayFr("2026-12-10", TODAY)).toBe("Demain");
    expect(plain(formatUpcomingDayFr("2026-12-12", TODAY))).toBe("Samedi 12 déc.");
  });
});
