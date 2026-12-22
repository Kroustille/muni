import { describe, expect, it } from "vitest";

import type { BookReadingDay } from "@/application/reading-days/reading-day-use-cases";
import { bookToday, notedToast } from "@/components/reading-days/book-reading-days-logic";

/** 026 US1, US2, D10: what a book's days say of today, and the toast of a day noted. */

const TODAY = "2026-12-22";

const row = (day: string, extra: Partial<BookReadingDay> = {}): BookReadingDay => ({
  day,
  page: null,
  recorded: true,
  finished: false,
  ...extra,
});

describe("bookToday", () => {
  it("is not recorded without a day, or with another day only", () => {
    const nothing = { recorded: false, todayPage: null, canRemove: false };
    expect(bookToday([], TODAY)).toEqual(nothing);
    expect(bookToday([row("2026-12-21", { page: 40 })], TODAY)).toEqual(nothing);
  });

  it("gives today's page and « Retirer ce jour » on a recorded day", () => {
    expect(bookToday([row(TODAY, { page: 212 }), row("2026-12-21")], TODAY)).toEqual({
      recorded: true,
      todayPage: 212,
      canRemove: true,
    });
  });

  it("counts the finish day as recorded, never removable", () => {
    for (const recorded of [true, false]) {
      expect(bookToday([row(TODAY, { recorded, finished: true })], TODAY)).toEqual({
        recorded: true,
        todayPage: null,
        canRemove: false,
      });
    }
  });
});

describe("notedToast", () => {
  const noted = (day: string, previousStatus: "to_read" | null = null) =>
    notedToast({ kind: "recorded", bookId: "b", day, previousStatus }, "Dune", TODAY);

  it("names yesterday and any other past day", () => {
    expect(noted("2026-12-21")).toBe("Lecture notée pour hier.");
    expect(noted("2026-12-16")).toBe("Lecture notée pour le mercredi 16 décembre.");
  });

  it("speaks as the button does when today is picked", () => {
    expect(noted(TODAY)).toBe("Lecture notée pour « Dune ».");
    expect(noted(TODAY, "to_read")).toBe("Lecture notée. « Dune » est en cours.");
  });
});
