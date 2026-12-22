import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  activitySquares,
  type SquaresWindow,
} from "@/application/memories-growth/activity-squares";
import { ActivitySquares } from "@/components/memories/activity-squares";

/** 027 FR-011, FR-024, FR-026: what the squares say to a screen reader and to a keyboard. */

const TODAY = "2026-12-22";
const COUNTS = new Map([
  ["2026-12-01", 2],
  ["2026-12-19", 5],
  ["2026-12-20", 1],
]);

function render(periodDay: string | null = null, window: SquaresWindow = 84): string {
  return renderToStaticMarkup(
    createElement(ActivitySquares, {
      squares: activitySquares(COUNTS, TODAY, window),
      periodDay,
      onOpenDay: () => {},
    }),
  );
}

const tags = (html: string, attribute: string) =>
  html.match(new RegExp(`<[a-z]+[^>]*${attribute}[^>]*>`, "gu")) ?? [];
const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag)?.[1] ?? null;
const cells = (html: string) => tags(html, 'role="gridcell"');
const cell = (html: string, day: string) =>
  cells(html).find((tag) => attr(tag, "data-date") === day)!;
/** The markup from `testId`'s tag on: enough to read what follows it. */
const from = (html: string, testId: string) =>
  html.slice(html.indexOf(`data-testid="${testId}"`)).replace(/^[^>]*>/u, "");
const text = (html: string) => html.replace(/<[^>]+>/gu, "|").replace(/\|+/gu, "|");

describe("ActivitySquares: the grid", () => {
  it("is a named grid of seven rows, one cell per day", () => {
    const html = render();
    const [grid, ...others] = tags(html, 'role="grid"');
    expect(others).toEqual([]);
    expect(attr(grid!, "data-testid")).toBe("timeline-squares");
    expect(attr(grid!, "aria-label")).toBe("Tes 12 dernières semaines");
    expect(attr(grid!, "aria-colcount")).toBe("13");
    expect(tags(html, 'role="row"')).toHaveLength(7);
    expect(cells(html)).toHaveLength(84);
    expect(cells(html).every((tag) => attr(tag, "data-testid") === "timeline-square")).toBe(true);
  });

  it("shows twelve months on a wide screen", () => {
    const html = render(null, 365);
    expect(attr(tags(html, 'role="grid"')[0]!, "aria-label")).toBe("Tes 12 derniers mois");
    expect(cells(html)).toHaveLength(365);
  });

  it("starts each row on its weekday, Monday first, with the column of its week", () => {
    const rows = render().split('role="row"').slice(1);
    expect(rows.map((row) => attr(cells(row)[0]!, "data-date"))).toEqual([
      "2026-10-05",
      "2026-10-06",
      "2026-09-30",
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
    ]);
    expect(attr(cell(render(), "2026-09-30"), "aria-colindex")).toBe("1");
    expect(attr(cell(render(), "2026-10-05"), "aria-colindex")).toBe("2");
    expect(attr(cell(render(), TODAY), "aria-colindex")).toBe("13");
  });

  it("names each day with its number, and carries it as attributes", () => {
    const html = render();
    const names = ["2026-12-19", "2026-12-20", "2026-12-01", TODAY].map((day) =>
      attr(cell(html, day), "aria-label"),
    );
    expect(names).toEqual([
      "samedi 19 décembre 2026 : 5 activités",
      "dimanche 20 décembre 2026 : 1 activité",
      "mardi 1er décembre 2026 : 2 activités",
      "mardi 22 décembre 2026 : 0 activité",
    ]);
    expect(attr(cell(html, "2026-12-19"), "data-count")).toBe("5");
    expect(attr(cell(html, "2026-12-19"), "data-shade")).toBe("4");
    expect(attr(cell(html, "2026-12-20"), "data-shade")).toBe("1");
    expect(attr(cell(html, TODAY), "data-shade")).toBe("0");
  });
});

describe("ActivitySquares: one keyboard stop", () => {
  const stops = (html: string) =>
    cells(html)
      .filter((tag) => attr(tag, "tabindex") === "0")
      .map((tag) => attr(tag, "data-date"));
  const selected = (html: string) =>
    cells(html)
      .filter((tag) => attr(tag, "aria-selected") === "true")
      .map((tag) => attr(tag, "data-date"));

  it("is today while no day is selected", () => {
    expect(stops(render())).toEqual([TODAY]);
    expect(selected(render())).toEqual([]);
  });

  it("is the day of the period, selected", () => {
    expect(stops(render("2026-12-19"))).toEqual(["2026-12-19"]);
    expect(selected(render("2026-12-19"))).toEqual(["2026-12-19"]);
  });

  it("is today when the period's day is out of the window", () => {
    expect(stops(render("2024-05-02"))).toEqual([TODAY]);
    expect(selected(render("2024-05-02"))).toEqual([]);
  });
});

describe("ActivitySquares: the caption and the legend", () => {
  it("keeps the caption's row when no day is selected, without a button", () => {
    const html = render();
    const [caption] = tags(html, 'data-testid="timeline-squares-caption"');
    expect(attr(caption!, "class")).toContain("min-h-11");
    expect(attr(caption!, "aria-live")).toBeNull();
    expect(html).not.toContain("timeline-squares-open");
    expect(html).not.toContain("Voir ce jour");
  });

  it.each([
    ["2026-12-19", "samedi 19 décembre · 5 activités"],
    ["2026-12-20", "dimanche 20 décembre · 1 activité"],
    ["2026-12-01", "mardi 1er décembre · 2 activités"],
  ])("writes the selected day's number (%s) and offers « Voir ce jour »", (day, expected) => {
    const html = from(render(day), "timeline-squares-caption");
    expect(html.replace(/<[^>]+>/gu, "")).toContain(expected);
    expect(text(from(html, "timeline-squares-open"))).toMatch(/^Voir ce jour/u);
  });

  it("says « moins » and « plus » in words, its five squares hidden from screen readers", () => {
    const html = from(render(), "timeline-squares-legend");
    expect(text(html)).toMatch(/^\|?moins\|plus/u);
    const samples = html.slice(html.indexOf("moins"), html.indexOf("plus"));
    expect(tags(samples, 'aria-hidden="true"')).toHaveLength(1);
    expect(samples.match(/bg-(trait|carre-\d)/gu)).toEqual([
      "bg-trait",
      "bg-carre-1",
      "bg-carre-2",
      "bg-carre-3",
      "bg-carre-4",
    ]);
  });
});
