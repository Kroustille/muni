import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PeriodSummary, SummaryPart } from "@/application/memories-growth/period-summary";
import {
  ALL_TIMELINE_FILTER,
  onlyChip,
  type TimelineFilter,
} from "@/application/memories-growth/timeline-filter";
import { WEEK_ACTIVITY_KINDS, type WeekActivityKind } from "@/application/today/week-sentence";
import { TimelineSummary } from "@/components/memories/timeline-summary";
import { summaryPartLines } from "@/components/memories/timeline-summary-text";
import type { MemoriesHighlights } from "@/domain/memories-highlights";
import type { CompositionRecapSummary } from "@/domain/recap";
import { buildAchievement, buildSouvenir } from "./fixtures";

/** 027 T2721 (FR-016, FR-017, FR-019, D12 to D14): what the summary says, and what it opens. */

const TODAY = "2026-12-22";
const NOTHING: PeriodSummary = { parts: [], highlights: null, composition: null, empty: false };

const props = (
  summary: Partial<PeriodSummary>,
  filter: TimelineFilter = ALL_TIMELINE_FILTER,
  onFilter: (filter: TimelineFilter) => void = () => {},
) => ({ summary: { ...NOTHING, ...summary }, today: TODAY, filter, onFilter });

const render = (...args: Parameters<typeof props>): string =>
  renderToStaticMarkup(createElement(TimelineSummary, props(...args)));

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag)?.[1] ?? null;
/** The opening tag and the text of each element with `testId`. */
function all(html: string, testId: string): { tag: string; text: string }[] {
  const found: { tag: string; text: string }[] = [];
  for (const open of html.matchAll(
    new RegExp(`<([a-z]+[0-9]?)[^>]*data-testid="${testId}"[^>]*>`, "gu"),
  )) {
    const tags = new RegExp(`<(/?)${open[1]}(?=[\\s>])[^>]*>`, "gu");
    tags.lastIndex = open.index;
    let depth = 0;
    for (let tag = tags.exec(html); tag !== null; tag = tags.exec(html)) {
      depth += tag[1] === "/" ? -1 : 1;
      if (depth > 0) continue;
      found.push({ tag: open[0], text: textOf(html.slice(open.index, tag.index)) });
      break;
    }
  }
  return found;
}
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/gu, "")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/gu, " ")
    .trim();
const texts = (html: string, testId: string) => all(html, testId).map(({ text }) => text);

const activity = (kind: WeekActivityKind, count: number): SummaryPart => ({
  kind: "activity",
  chip: kind === "book" ? "book" : "movie",
  activity: { kind, count },
});
const souvenirs = (count: number): SummaryPart => ({ kind: "souvenirs", chip: "souvenirs", count });
const reading = (count: number): SummaryPart => ({ kind: "readingDays", chip: "book", count });
const code = (count: number, ideas?: number): SummaryPart => ({
  kind: "code",
  chip: "code",
  code: { kind: "days", count, current: "month", ...(ideas === undefined ? {} : { ideas }) },
});
const ideas = (noted: number, realized: number): SummaryPart => ({
  kind: "ideas",
  chip: realized > 0 ? "ideas" : null,
  noted,
  realized,
});

/** The line of the counts, as one reads it. */
const sentence = (...parts: SummaryPart[]) =>
  texts(render({ parts }), "timeline-summary-counts")[0];

describe("the counts (FR-016)", () => {
  it("reads as one line, the current month included: no « ce mois-ci » (D12)", () => {
    expect(
      sentence(souvenirs(4), activity("movie", 6), activity("book", 2), reading(9), code(12, 5)),
    ).toBe(
      "4 souvenirs · 6 films vus · 2 livres terminés · 9 jours de lecture · 12 jours de code, 5 idées réalisées",
    );
  });

  it("takes the singular", () => {
    expect(
      sentence(souvenirs(1), activity("movie", 1), activity("book", 1), reading(1), code(1, 1)),
    ).toBe(
      "1 souvenir · 1 film vu · 1 livre terminé · 1 jour de lecture · 1 jour de code, 1 idée réalisée",
    );
  });

  it("says the projects of a single day, and the ideas noted and realised", () => {
    const projects: SummaryPart = {
      kind: "code",
      chip: "code",
      code: { kind: "projects", count: 2 },
    };
    expect(sentence(projects, ideas(8, 2))).toBe("2 projets avancés · 8 idées notées, 2 réalisées");
    expect(sentence(ideas(0, 1))).toBe("1 idée réalisée");
    expect(sentence(ideas(1, 0))).toBe("1 idée notée");
  });

  it("puts the counts in bold, wherever they are", () => {
    const html = render({ parts: [souvenirs(4), activity("movie", 6), ideas(8, 2)] });
    const strong = [...html.matchAll(/<strong[^>]*>([^<]*)<\/strong>/gu)].map((match) => match[1]);
    expect(strong).toEqual(["4 souvenirs", "6 films", "8 idées", "2 réalisées"]);
  });

  it("puts a full period in two lines a part, every number at the start of one", () => {
    const parts = [souvenirs(4), activity("movie", 6), reading(9), code(12, 5), ideas(8, 2)];
    expect(
      parts.map((part) => summaryPartLines(part).map((line) => line.map((s) => s.text))),
    ).toEqual([
      [["4 souvenirs"]],
      [["6 films"], [" vus"]],
      [["9 jours"], [" de lecture"]],
      [
        ["12 jours", " de code, "],
        ["5 idées", " réalisées"],
      ],
      [["8 idées", " notées, "], ["2 réalisées"]],
    ]);
    const full = [...parts, activity("book", 2), activity("episode", 3)];
    expect(texts(render({ parts: full }), "timeline-summary-part")).toEqual([
      "4 souvenirs",
      "6 films vus",
      "9 jours de lecture",
      "12 jours de code, 5 idées réalisées",
      "8 idées notées, 2 réalisées",
      "2 livres terminés",
      "3 épisodes vus",
    ]);
  });

  it("has words for every kind of « Ta semaine »", () => {
    for (const kind of WEEK_ACTIVITY_KINDS) {
      expect(sentence(activity(kind, 3)), kind).toMatch(/^3 \p{L}+/u);
    }
  });
});

describe("the parts filter the thread (US2-4)", () => {
  const parts = [souvenirs(4), activity("movie", 6), activity("episode", 3), code(2), ideas(1, 0)];

  it("names each part's kind, and makes a button of those with a chip", () => {
    const shown = all(render({ parts }), "timeline-summary-part").map(({ tag }) => [
      attr(tag, "data-kind"),
      tag.startsWith("<button"),
      attr(tag, "aria-pressed"),
    ]);
    expect(shown).toEqual([
      ["souvenirs", true, "false"],
      ["movie", true, "false"],
      ["episode", true, "false"],
      ["code", true, "false"],
      // Noted ideas have no line to show (D14).
      ["ideas", false, null],
    ]);
  });

  it("reads as pressed when its chip is alone, on both parts of the same chip", () => {
    const pressed = (filter: TimelineFilter) =>
      all(render({ parts }, filter), "timeline-summary-part")
        .filter(({ tag }) => attr(tag, "aria-pressed") === "true")
        .map(({ tag }) => attr(tag, "data-kind"));
    const films = onlyChip(ALL_TIMELINE_FILTER, "movie");
    expect(pressed(films)).toEqual(["movie", "episode"]);
    expect(pressed({ ...films, souvenirs: true })).toEqual([]);
  });

  it("applies the chip, and shows everything again at the second tap", () => {
    const onFilter = vi.fn<(filter: TimelineFilter) => void>();
    const films = onlyChip(ALL_TIMELINE_FILTER, "movie");
    const tap = (filter: TimelineFilter) => {
      const tree = TimelineSummary(props({ parts }, filter, onFilter));
      (find(tree, "data-kind", "movie").props.onClick as () => void)();
    };
    tap(ALL_TIMELINE_FILTER);
    expect(onFilter).toHaveBeenLastCalledWith(films);
    tap(films);
    expect(onFilter).toHaveBeenLastCalledWith(ALL_TIMELINE_FILTER);
  });
});

describe("« Moments forts » (FR-017)", () => {
  const highlights = (count: number): MemoriesHighlights => ({
    souvenirs: Array.from({ length: count }, (_, n) =>
      buildSouvenir({
        id: `s${n + 1}`,
        title: `Souvenir ${n + 1}`,
        occurredOn: "2026-11-08",
        favourite: n === 0,
      }),
    ),
    moreSouvenirs: 0,
    achievements: [buildAchievement({ id: "a1", title: "Semi-marathon", earnedOn: "2026-11-03" })],
    goalsCompleted: [{ goalId: "g1", title: "Lire 3 livres", completedOn: "2026-11-30" }],
  });

  it("shows every row when there are five or fewer, each opening its page", () => {
    const html = render({ highlights: highlights(3) });
    expect(texts(html, "timeline-highlights")[0]).toMatch(/^Moments forts/u);
    const rows = all(html, "timeline-highlight");
    expect(rows.map(({ tag }) => [attr(tag, "data-kind"), attr(tag, "href")])).toEqual([
      ["souvenir", "/souvenirs/s1"],
      ["souvenir", "/souvenirs/s2"],
      ["souvenir", "/souvenirs/s3"],
      ["achievement", "/progression/realisations/a1"],
      ["goal", "/progression/objectifs/g1"],
    ]);
    expect(rows[0]!.text).toBe("Souvenir 1Souvenir · 8 nov.Favori");
    expect(all(html, "timeline-highlights-more")).toEqual([]);
  });

  it("keeps five rows, then says how many others are in the thread", () => {
    const six = render({ highlights: highlights(4) });
    expect(all(six, "timeline-highlight")).toHaveLength(5);
    expect(texts(six, "timeline-highlights-more")).toEqual(["et 1 autre dans le fil"]);
    const twelve = render({ highlights: highlights(10) });
    expect(all(twelve, "timeline-highlight")).toHaveLength(5);
    expect(texts(twelve, "timeline-highlights-more")).toEqual(["et 7 autres dans le fil"]);
  });

  it("is not there without any", () => {
    expect(render({ parts: [souvenirs(1)] })).not.toContain("Moments forts");
  });
});

describe("the composition line (022)", () => {
  const base: CompositionRecapSummary = {
    sessions: 11,
    totalMinutes: 860,
    minutesByStage: [
      { stage: "arrangement", minutes: 500 },
      { stage: null, minutes: 360 },
    ],
    finished: [{ id: "c1", title: "Aurore", finishedOn: "2026-11-12" }],
    released: [{ id: "c2", title: "Nuit claire", releasedOn: "2026-11-20" }],
  };
  const composition = (overrides: Partial<CompositionRecapSummary> = {}) =>
    render({ composition: { ...base, ...overrides } });
  const summaryLine = (html: string) => textOf(/<summary[^>]*>.*?<\/summary>/u.exec(html)![0]);

  it("is folded, and opens on the time per stage and what came out", () => {
    const html = composition();
    const [line] = all(html, "timeline-composition");
    expect(line!.tag).toMatch(/^<details/u);
    expect(line!.tag).not.toMatch(/\sopen/u);
    expect(summaryLine(html)).toBe("Composition : 11 séances · 14 h 20");
    expect(texts(html, "timeline-composition-stages")).toEqual(["Arrangement8 h 20Sans étape6 h"]);
    expect(texts(html, "timeline-composition-outcomes")).toEqual([
      "1 composition terminée · 1 morceau sorti : Nuit claire",
    ]);
  });

  it("counts the sessions alone when no duration is known", () => {
    const html = composition({ sessions: 1, totalMinutes: 0, minutesByStage: [] });
    expect(summaryLine(html)).toBe("Composition : 1 séance");
    expect(all(html, "timeline-composition-stages")).toEqual([]);
    expect(all(html, "timeline-composition-outcomes")).toHaveLength(1);
  });

  it("is a plain line when it has nothing more to open", () => {
    const bare = { totalMinutes: 0, minutesByStage: [], finished: [] };
    const released = composition({ ...bare, sessions: 0 });
    expect(released).not.toContain("<details");
    expect(texts(released, "timeline-composition")).toEqual([
      "Composition : 1 morceau sorti : Nuit claire",
    ]);
    const sessions = composition({ ...bare, sessions: 3, released: [] });
    expect(sessions).not.toContain("<details");
    expect(texts(sessions, "timeline-composition")).toEqual(["Composition : 3 séances"]);
  });
});

describe("a period with nothing (D13)", () => {
  it("shows the calm line, and nothing else", () => {
    const html = render({ empty: true });
    expect(texts(html, "timeline-summary-empty")).toEqual([
      "Rien de particulier sur cette période — et c'est très bien.",
    ]);
    expect(html).not.toContain("timeline-summary-part");
  });

  it("says nothing when the period has lines but nothing to count", () => {
    expect(render({})).toBe("");
  });

  it("has a hidden heading that names it", () => {
    const html = render({ parts: [souvenirs(1)] });
    const [section] = all(html, "timeline-summary");
    const id = attr(section!.tag, "aria-labelledby")!;
    expect(html).toMatch(
      new RegExp(`<h2 id="${id}" class="sr-only">Résumé de la période</h2>`, "u"),
    );
  });
});

/** The first element whose `prop` is `value`, through the components of the tree (links apart). */
function find(node: ReactNode, prop: string, value: string): ReactElement<Record<string, unknown>> {
  const found = search(node, (element) => element.props[prop] === value);
  if (!found) throw new Error(`no element with ${prop} ${value}`);
  return found;
}

function search(
  node: ReactNode,
  match: (element: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = search(child, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (match(node)) return node;
  const { type, props: own } = node;
  if (typeof type === "function" && !("href" in own)) {
    return search((type as (props: unknown) => ReactNode)(own), match);
  }
  return search(own.children as ReactNode, match);
}
