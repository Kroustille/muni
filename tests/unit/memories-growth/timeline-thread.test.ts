import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { LifeThread, ThreadMonth } from "@/application/memories-growth/life-thread";
import type { TimelineEntry } from "@/application/memories-growth/timeline";
import { TimelineThread } from "@/components/memories/timeline-thread";

/** 027 T2725 (FR-007, FR-020, FR-022): what the thread shows of `buildLifeThread`. */

const TODAY = "2026-12-22";

const reading = (day: string): TimelineEntry => ({
  kind: "reading",
  occurredOn: day,
  bookId: day,
  title: "Dune",
  page: 212,
});
const achievement = (day: string): TimelineEntry => ({
  kind: "achievement",
  occurredOn: day,
  achievementId: day,
  title: "Semi-marathon",
});
const goal = (day: string): TimelineEntry => ({
  kind: "goal_completed",
  occurredOn: day,
  goalId: day,
  title: "Un film par semaine",
});

function month(number: number, days: number[], whole = true): ThreadMonth {
  const date = (day: number) => `2026-${number}-${String(day).padStart(2, "0")}`;
  return {
    year: 2026,
    month: number,
    whole,
    days: days.map((day) => ({ date: date(day), entries: [reading(date(day))] })),
  };
}

const EMPTY: LifeThread = { months: [], next: null, earlierFrom: null, hiddenInPeriod: 0 };

function render(thread: Partial<LifeThread>, isAll = true): string {
  return renderToStaticMarkup(
    createElement(TimelineThread, {
      thread: { ...EMPTY, ...thread },
      today: TODAY,
      isAll,
      onLoadEarlier: () => {},
      onShowAll: () => {},
    }),
  );
}

/** The test ids of `wanted`, in the order they show. */
const order = (html: string, ...wanted: string[]) =>
  [...html.matchAll(/data-testid="([^"]+)"/gu)]
    .map((match) => match[1]!)
    .filter((id) => wanted.includes(id));
const text = (html: string) => html.replace(/<[^>]+>/gu, "|").replace(/\|+/gu, "|");

describe("TimelineThread: « Plus tôt »", () => {
  const ids = ["timeline-earlier", "timeline-month", "timeline-day"];

  it("goes inside the month when the period starts in the middle of it", () => {
    const html = render({ months: [month(12, [17, 14, 13])], earlierFrom: "2026-12-13" });
    expect(order(html, ...ids)).toEqual([
      "timeline-month",
      "timeline-day",
      "timeline-day",
      "timeline-earlier",
      "timeline-day",
    ]);
    expect(text(html)).toContain("|Plus tôt|");
  });

  it("goes above the month's heading when its first day shown is earlier", () => {
    const html = render({
      months: [month(12, [3]), month(11, [28, 12])],
      earlierFrom: "2026-11-28",
    });
    expect(order(html, ...ids)).toEqual([
      "timeline-month",
      "timeline-day",
      "timeline-earlier",
      "timeline-month",
      "timeline-day",
      "timeline-day",
    ]);
  });

  it("does not show without an earlier day", () => {
    expect(render({ months: [month(12, [3])] })).not.toContain("timeline-earlier");
  });
});

describe("TimelineThread: the months", () => {
  it("counts the moments of whole months only", () => {
    const html = render({ months: [month(12, [3], false), month(11, [28, 12])] });
    expect(text(html)).toContain("|Décembre|2026|");
    expect(text(html)).toContain("|Novembre|2026 · 2 moments|");
  });

  it("tells which lines count in the squares", () => {
    const day = "2026-12-03";
    const html = render({
      months: [
        {
          ...month(12, []),
          days: [{ date: day, entries: [achievement(day), goal(day), reading(day)] }],
        },
      ],
    });
    const lines = html.match(/<li[^>]*data-testid="timeline-entry"[^>]*>/gu)!;
    expect(
      lines.map((line) => [
        /data-kind="([^"]+)"/u.exec(line)![1],
        /data-counted="([^"]+)"/u.exec(line)![1],
      ]),
    ).toEqual([
      ["achievement", "false"],
      ["goal_completed", "false"],
      ["reading", "true"],
    ]);
    expect(html).toContain(`data-date="${day}"`);
  });

  it("offers the next month, or says where the thread starts", () => {
    const more = render({ months: [month(12, [3])], next: { year: 2026, month: 9 } });
    expect(text(more)).toContain("|Voir septembre 2026|");
    expect(more).not.toContain("timeline-start");

    const all = render({ months: [month(12, [3])] });
    expect(all).toContain("timeline-start");
    expect(all).not.toContain("timeline-load-earlier");
  });
});

describe("TimelineThread: the filter's messages", () => {
  const ids = ["timeline-hidden", "timeline-filter-empty"];

  it("says how many moments of the period the filter hides", () => {
    const html = render({ months: [month(12, [3])], hiddenInPeriod: 3 }, false);
    expect(order(html, ...ids)).toEqual(["timeline-hidden"]);
    expect(text(html)).toContain("|3 moments masqués par le filtre|Tout afficher|");
    expect(text(render({ months: [month(12, [3])], hiddenInPeriod: 1 }, false))).toContain(
      "|1 moment masqué par le filtre|",
    );
  });

  it("says that nothing is left, and only that", () => {
    const html = render({ hiddenInPeriod: 3 }, false);
    expect(order(html, ...ids)).toEqual(["timeline-filter-empty"]);
    // Escaped apostrophe: only the start of « Rien pour ce filtre pour l'instant. ».
    expect(text(html)).toContain("|Rien pour ce filtre pour l");
    expect(text(html)).toContain("|Tout afficher|");
  });

  it("says neither when the filter hides nothing", () => {
    expect(order(render({ months: [month(12, [3])] }, false), ...ids)).toEqual([]);
    expect(order(render({}), ...ids)).toEqual([]);
  });
});
