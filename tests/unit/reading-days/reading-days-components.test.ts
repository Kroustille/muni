import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { BookReadingDay } from "@/application/reading-days/reading-day-use-cases";
import { DoneTodayButton } from "@/components/progress/done-today-button";
import { withClampedTitle } from "@/components/reading-days/clamped-title";
import { ReadTodayButton } from "@/components/reading-days/read-today-button";
import {
  ReadingDaysSection,
  type ReadingDaysSectionProps,
} from "@/components/reading-days/reading-days-section";
import {
  READING_DAYS_FIRST,
  groupReadingDays,
  readingDayText,
} from "@/components/reading-days/reading-days-section-logic";
import {
  PageField,
  WhereAreYouSheet,
  pageErrorText,
  type WhereAreYouSheetProps,
} from "@/components/reading-days/where-are-you-sheet";

/** 026 US1, US2, FR-005 to FR-008: the button, « Où en es-tu ? » and « Jours de lecture ». */

const TODAY = "2026-12-22";

/** Text of a markup fragment: tags dropped, the entities React writes decoded. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");

/** The opening tag that carries `data-testid={testId}`, entities decoded, or null. */
function tag(html: string, testId: string): string | null {
  const found = new RegExp(`<[a-z][^>]*data-testid="${testId}"[^>]*>`).exec(html);
  return found ? found[0].replaceAll("&#x27;", "'") : null;
}

describe("DoneTodayButton: wrap", () => {
  const render = (wrap?: boolean) =>
    renderToStaticMarkup(
      createElement(DoneTodayButton, { pressed: false, label: "Fait", onPress: () => {}, wrap }),
    );

  it("changes nothing when it is absent", () => {
    expect(render()).toBe(render(false));
    expect(render()).toContain("shrink-0 select-none");
    expect(render()).toMatch(/<\/svg>Fait<\/button>$/);
  });

  it("lets the label shrink and wrap beside an icon that keeps its size", () => {
    const html = render(true);
    expect(html).toContain("min-w-0");
    expect(html).toMatch(/<svg[^>]*class="[^"]*shrink-0/);
    expect(html).toMatch(/<span class="[^"]*min-w-0[^"]*">Fait<\/span>/);
  });
});

describe("withClampedTitle", () => {
  const render = (text: string, title: string) =>
    renderToStaticMarkup(createElement("p", null, withClampedTitle(text, title)));

  it.each(["Lecture notée pour « Dune ».", "Lecture notée. « Dune » est en cours."])(
    "cuts only the title of %s, and keeps the text whole",
    (text) => {
      const html = render(text, "Dune");
      expect(textOf(html)).toBe(text);
      expect(html).toContain('<span class="truncate">Dune</span>');
    },
  );

  it("leaves a text without the title as it is", () => {
    expect(render("Lecture notée pour hier.", "Dune")).toBe("<p>Lecture notée pour hier.</p>");
  });

  it("does not take a title that is also a word of the sentence", () => {
    const text = "Lecture notée. « Lecture » est en cours.";
    expect(render(text, "Lecture")).toMatch(/^<p>Lecture notée\. <span/);
    expect(textOf(render(text, "Lecture"))).toBe(text);
  });
});

describe("ReadTodayButton", () => {
  const render = (pressed: boolean, fullWidth?: boolean) =>
    renderToStaticMarkup(
      createElement(ReadTodayButton, { title: "Dune", pressed, onPress: () => {}, fullWidth }),
    );

  it("reads « J'ai lu aujourd'hui », then « Lu aujourd'hui » with a check", () => {
    expect(textOf(render(false))).toBe("J'ai lu aujourd'hui");
    expect(textOf(render(true))).toBe("Lu aujourd'hui");
    expect(render(true)).toContain("lucide-circle-check");
    expect(render(false)).not.toContain("lucide-circle-check");
  });

  it("carries its state and names the book", () => {
    expect(tag(render(false), "read-today")).toContain('aria-pressed="false"');
    expect(tag(render(true), "read-today")).toContain('aria-pressed="true"');
    for (const pressed of [false, true]) {
      expect(tag(render(pressed), "read-today")).toContain(
        `aria-label="J'ai lu aujourd'hui : Dune"`,
      );
    }
  });

  it("is 44 px high at least and takes two lines in a narrow tile", () => {
    const button = tag(render(false, true), "read-today")!;
    expect(button).toContain("min-h-11");
    expect(button).toContain("w-full");
    expect(button).toContain("min-w-0");
    expect(button).not.toContain("shrink-0");
  });

  it("hands the tap to its owner, pressed or not", () => {
    for (const pressed of [false, true]) {
      const onPress = vi.fn();
      const tree = ReadTodayButton({ title: "Dune", pressed, onPress }) as ReactElement<{
        onPress: () => void;
      }>;
      tree.props.onPress();
      expect(onPress).toHaveBeenCalledOnce();
    }
  });
});

describe("WhereAreYouSheet", () => {
  const render = (props: Partial<WhereAreYouSheetProps> = {}) =>
    renderToStaticMarkup(
      createElement(WhereAreYouSheet, {
        open: true,
        title: "Le Nom de la rose",
        page: 212,
        pageCount: 640,
        canRemove: true,
        onSave: async () => null,
        onRemove: () => {},
        onClose: () => {},
        ...props,
      }),
    );

  it("renders nothing while closed", () => {
    expect(render({ open: false })).toBe("");
  });

  it("asks « Où en es-tu ? » about the book, with the page filled in", () => {
    const text = textOf(render());
    expect(text).toContain("Où en es-tu ?");
    expect(text).toContain("Le Nom de la rose");
    expect(tag(render(), "where-are-you-page")).toContain('value="212"');
    expect(tag(render(), "where-are-you-page")).toContain('inputMode="numeric"');
    expect(tag(render({ page: null }), "where-are-you-page")).toContain('value=""');
  });

  it("says « sur {total} » only when the total is known", () => {
    expect(textOf(render())).toContain("sur 640");
    expect(textOf(render({ pageCount: null }))).not.toContain("sur ");
  });

  it("offers « Retirer ce jour » only when it is allowed", () => {
    expect(textOf(render())).toContain("Retirer ce jour");
    expect(textOf(render({ canRemove: false }))).not.toContain("Retirer ce jour");
  });

  it("has one primary action, « Enregistrer »", () => {
    expect(render().match(/data-variant="primary"/g)).toHaveLength(1);
    expect(textOf(render())).toContain("Enregistrer");
  });

  it("answers a wrong page calmly", () => {
    expect(pageErrorText("tooHigh", 640)).toBe("Ce livre a 640 pages.");
    expect(pageErrorText("invalid", 640)).toBe("Nombre de pages invalide.");
    expect(pageErrorText("tooHigh", null)).toBe("Nombre de pages invalide.");
  });

  it("ties the error and the total to the field", () => {
    const field = (error: string | null) =>
      renderToStaticMarkup(
        createElement(PageField, {
          id: "p",
          value: "700",
          onChange: () => {},
          pageCount: 640,
          error,
        }),
      );
    const wrong = field("Ce livre a 640 pages.");
    expect(tag(wrong, "where-are-you-page")).toContain('aria-invalid="true"');
    expect(tag(wrong, "where-are-you-page")).toContain('aria-describedby="p-total p-error"');
    expect(wrong).toMatch(/<p id="p-error" role="alert"[^>]*>Ce livre a 640 pages\.<\/p>/);
    expect(tag(field(null), "where-are-you-page")).toContain('aria-describedby="p-total"');
    expect(field(null)).not.toContain("aria-invalid");
  });
});

const day = (value: string, over: Partial<BookReadingDay> = {}): BookReadingDay => ({
  day: value,
  page: null,
  recorded: true,
  finished: false,
  ...over,
});

/** `count` days in a row, newest first, from `2026-12-20` back. */
const manyDays = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    day(new Date(Date.UTC(2026, 11, 20 - index)).toISOString().slice(0, 10)),
  );

describe("groupReadingDays", () => {
  it("groups by month, newest first, whatever the order given", () => {
    const { months, hasMore } = groupReadingDays(
      [day("2026-11-30"), day("2026-12-16"), day("2025-12-16"), day("2026-12-01")],
      10,
    );
    expect(months.map((month) => [month.month, month.days.map((row) => row.day)])).toEqual([
      ["2026-12", ["2026-12-16", "2026-12-01"]],
      ["2026-11", ["2026-11-30"]],
      ["2025-12", ["2025-12-16"]],
    ]);
    expect(hasMore).toBe(false);
  });

  it("cuts to the visible days and says there is more", () => {
    const shown = (count: number, visible: number) => {
      const { months, hasMore } = groupReadingDays(manyDays(count), visible);
      return [months.flatMap((month) => month.days).length, hasMore];
    };
    expect(shown(10, READING_DAYS_FIRST)).toEqual([10, false]);
    expect(shown(11, READING_DAYS_FIRST)).toEqual([10, true]);
    expect(shown(11, 40)).toEqual([11, false]);
  });
});

describe("readingDayText", () => {
  it.each([
    [day("2026-12-16", { page: 212 }), "mercredi 16 décembre · p. 212"],
    [day("2026-12-16"), "mercredi 16 décembre"],
    [day("2026-12-01"), "mardi 1er décembre"],
    [day("2026-12-16", { page: 640, finished: true }), "mercredi 16 décembre · Terminé"],
  ])("%o", (row, text) => {
    expect(readingDayText(row)).toBe(text);
  });
});

describe("ReadingDaysSection", () => {
  const render = (props: Partial<ReadingDaysSectionProps> = {}) => {
    const days = props.days ?? [];
    return renderToStaticMarkup(
      createElement(ReadingDaysSection, {
        days,
        count: days.length,
        today: TODAY,
        notice: null,
        onYesterday: () => {},
        onPickDay: async () => {},
        onRemove: () => {},
        ...props,
      }),
    );
  };
  const rows = (html: string) => [...html.matchAll(/data-day="([^"]+)"/g)].map((match) => match[1]);

  it("shows only « Hier » and « Autre jour… » without any day, and no « 0 jour »", () => {
    const html = render();
    expect(textOf(html)).toBe("Jours de lectureHierAutre jour…");
    expect(tag(html, "reading-days-count")).toBeNull();
  });

  it("counts the days with the right plural", () => {
    expect(textOf(render({ days: manyDays(1) }))).toContain("1 jour de lecture");
    expect(textOf(render({ days: manyDays(5) }))).toContain("5 jours de lecture");
  });

  it("lists the days by month, newest first, each with its page", () => {
    const html = render({
      days: [day("2026-12-16", { page: 212 }), day("2026-12-01"), day("2026-11-30", { page: 9 })],
    });
    expect(rows(html)).toEqual(["2026-12-16", "2026-12-01", "2026-11-30"]);
    const text = textOf(html);
    expect(text).toContain("décembre 2026mercredi 16 décembre · p. 212");
    expect(text).toContain("novembre 2026lundi 30 novembre · p. 9");
  });

  it("shows 10 days, then « Voir plus »", () => {
    expect(rows(render({ days: manyDays(10) }))).toHaveLength(10);
    expect(textOf(render({ days: manyDays(10) }))).not.toContain("Voir plus");
    expect(rows(render({ days: manyDays(11) }))).toHaveLength(10);
    expect(textOf(render({ days: manyDays(11) }))).toContain("Voir plus");
  });

  it("names the day each 44 px remove button takes away", () => {
    const button = tag(render({ days: [day("2026-12-16")] }), "reading-day-remove")!;
    expect(button).toContain('aria-label="Retirer ce jour : mercredi 16 décembre"');
    expect(button).toContain("size-11");
  });

  it("reads « Terminé » on the finish day, without a remove button", () => {
    for (const recorded of [false, true]) {
      const html = render({ days: [day("2026-12-16", { finished: true, recorded })] });
      expect(textOf(html)).toContain("mercredi 16 décembre · Terminé");
      expect(tag(html, "reading-day-remove")).toBeNull();
    }
  });

  it("shows « Hier » as noted when yesterday counts", () => {
    expect(tag(render(), "reading-days-yesterday")).toContain('aria-pressed="false"');
    const noted = render({ days: [day("2026-12-21")] });
    expect(tag(noted, "reading-days-yesterday")).toContain('aria-pressed="true"');
  });

  it("announces « Déjà noté. » in a status line that is always there", () => {
    expect(render()).toMatch(/role="status"[^>]*><\/p>/);
    expect(render({ notice: "Déjà noté." })).toMatch(/role="status"[^>]*>Déjà noté\.<\/p>/);
  });
});
