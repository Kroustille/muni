import { describe, expect, it } from "vitest";

import { createLifeLedger, type LifeLedger } from "@/application/memories-growth/life-ledger";
import {
  buildPeriodSummary,
  type PeriodSummary,
  type SummaryPart,
} from "@/application/memories-growth/period-summary";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import { periodHolding, resolvePeriodBounds } from "@/application/recap/period";
import { WEEK_ACTIVITY_KINDS } from "@/application/today/week-sentence";
import { newItem, updateItem, type ItemPatch, type ItemType } from "@/domain/item";
import type { MusicCompositionRecapRow } from "@/domain/music-practice/recap-types";
import type { RecapPeriodGranularity, RecapPeriodResolved } from "@/domain/recap";
import { buildProgress, buildProject } from "../code-projects/fixtures";
import { buildReadingDay, stampAt } from "../reading-days/fixtures";
import { buildAchievement, buildGoal, buildSouvenir } from "./fixtures";
import {
  createLife,
  dayBefore,
  emptyLife,
  LIFE_TOMORROW,
  lifeId,
  randomLife,
  seededYear,
  type LifeRows,
} from "./life-fixtures";

/**
 * 027 T2719 (FR-016, FR-017, FR-019): the period counted by kind from the ledger's own lines.
 */

/** A Tuesday; its week runs from 30 November to 6 December. */
const DAY = "2026-12-01";
const NOTED_ON = "2026-10-10";

async function load(rows: Partial<LifeRows>): Promise<LifeLedger> {
  const life = await createLife({ ...emptyLife(), ...rows });
  return createLifeLedger({
    recap: life.recap,
    items: life.items,
    souvenirs: life.souvenirs,
    achievements: life.achievements,
    completedGoals: (range, sources) => life.goalUseCases.listCompleted(range, sources),
    readingDays: (items) => createReadingDaysQuery({ items, days: life.readingDayStore }),
    now: life.now,
  }).load();
}

const holding = (granularity: RecapPeriodGranularity, day = DAY): RecapPeriodResolved =>
  resolvePeriodBounds(periodHolding(day, granularity));

const summarize = async (
  rows: Partial<LifeRows>,
  granularity: RecapPeriodGranularity = "week",
): Promise<PeriodSummary> => buildPeriodSummary(await load(rows), holding(granularity));

const item = (type: ItemType, n: number, title: string, patch: ItemPatch = {}) =>
  updateItem(
    newItem({
      id: lifeId(type === "idea" ? "5" : "1", n),
      type,
      title,
      createdAt: `${NOTED_ON}T10:00:00.000Z`,
      ...(type === "idea" ? { notes: title } : {}),
    }),
    patch,
  );

const film = (n: number, watchedAt = DAY) =>
  item("movie", n, `Film ${n}`, { status: "watched", mediaKind: "film", watchedAt });

function realizedIdea(n: number, day = DAY, patch: ItemPatch = {}) {
  const stamp = stampAt(`${day}T08:00:00.000Z`);
  return item("idea", n, `Idée ${n}`, {
    status: "realized",
    realizedOn: day,
    fieldsUpdatedAt: { status: stamp, realizedOn: stamp },
    ...patch,
  });
}

const PROJECTS = [lifeId("c", 1), lifeId("c", 2)] as const;
const projects = PROJECTS.map((id, n) => buildProject({ id, name: `Projet ${n + 1}` }));

/** What a part is and what it counts, without its chip. */
function told(part: SummaryPart) {
  switch (part.kind) {
    case "activity":
      return [part.activity.kind, part.activity.count];
    case "code":
      return ["code", part.code.count];
    case "ideas":
      return ["ideas", part.noted, part.realized];
    default:
      return [part.kind, part.count];
  }
}
const kindOf = (part: SummaryPart) => told(part)[0];
const chips = ({ parts }: PeriodSummary) =>
  Object.fromEntries(parts.map((part) => [kindOf(part), part.chip]));

const NOTHING: PeriodSummary = { parts: [], highlights: null, composition: null, empty: true };

describe("the parts of the summary (FR-016)", () => {
  it("reads souvenirs, then the kinds of « Ta semaine », code, ideas: none is forgotten", async () => {
    const { parts } = buildPeriodSummary(await load(await seededYear()), holding("year"));

    const weekKinds = WEEK_ACTIVITY_KINDS.map((kind) =>
      kind === "readingDay" ? "readingDays" : kind === "codeProject" ? "code" : kind,
    );
    expect(parts.map(kindOf)).toEqual(["souvenirs", ...weekKinds, "ideas"]);
    expect(parts.map(kindOf)).toEqual([
      "souvenirs",
      "movie",
      "episode",
      "book",
      "readingDays",
      "workout",
      "recipe",
      "track",
      "practice",
      "composition",
      "compositionSession",
      "djSet",
      "plantCare",
      "code",
      "ideas",
    ]);
  });

  it("gives each part the chip that shows its lines", async () => {
    const summary = buildPeriodSummary(await load(await seededYear()), holding("year"));
    expect(chips(summary)).toEqual({
      souvenirs: "souvenirs",
      movie: "movie",
      episode: "movie",
      book: "book",
      readingDays: "book",
      workout: "fitness",
      recipe: "recipe",
      track: "music_track",
      practice: "music_track",
      composition: "music_track",
      compositionSession: "music_track",
      djSet: "music_track",
      plantCare: "plants",
      code: "code",
      ideas: "ideas",
    });
  });

  it("counts the period only, and says nothing of what it does not hold", async () => {
    const rows = {
      souvenirs: [
        buildSouvenir({ id: lifeId("d", 1), occurredOn: DAY }),
        buildSouvenir({ id: lifeId("d", 2), occurredOn: "2026-12-06" }),
        buildSouvenir({ id: lifeId("d", 3), occurredOn: "2026-12-07" }),
      ],
      items: [film(1), film(2, "2026-11-30"), film(3, "2026-11-29")],
    };
    const week = await summarize(rows);
    expect(week.parts.map(told)).toEqual([
      ["souvenirs", 2],
      ["movie", 2],
    ]);
    expect((await summarize(rows, "day")).parts.map(told)).toEqual([
      ["souvenirs", 1],
      ["movie", 1],
    ]);
    expect((await summarize(rows, "month")).parts.map(told)).toEqual([
      ["souvenirs", 3],
      ["movie", 1],
    ]);
  });

  it("gives « idées notées » alone no chip: noted ideas have no line (D14)", async () => {
    const noted = item("idea", 1, "Une idée", { status: "open" });
    const summary = buildPeriodSummary(await load({ items: [noted] }), holding("month", NOTED_ON));
    expect(summary.parts).toEqual([{ kind: "ideas", chip: null, noted: 1, realized: 0 }]);
  });

  it("counts the ideas noted and realised in the period, each on its own day", async () => {
    const items = [realizedIdea(1), realizedIdea(2), item("idea", 3, "Autre", { status: "open" })];
    expect((await summarize({ items })).parts).toEqual([
      { kind: "ideas", chip: "ideas", noted: 0, realized: 2 },
    ]);
    expect((await summarize({ items }, "year")).parts).toEqual([
      { kind: "ideas", chip: "ideas", noted: 3, realized: 2 },
    ]);
  });
});

describe("the days of code (020, 024)", () => {
  const code = async (): Promise<Partial<LifeRows>> => ({
    projects,
    progress: [
      await buildProgress({ projectId: PROJECTS[0], progressOn: DAY }),
      await buildProgress({ projectId: PROJECTS[1], progressOn: DAY }),
      await buildProgress({ projectId: PROJECTS[0], progressOn: "2026-12-03" }),
    ],
    // One idea on a recorded day, two on a day that nobody recorded.
    items: [
      realizedIdea(1, DAY, { projectId: PROJECTS[0] }),
      realizedIdea(2, "2026-12-04", { projectId: PROJECTS[1] }),
      realizedIdea(3, "2026-12-04", { projectId: PROJECTS[1] }),
    ],
  });

  it("counts the days, the one held only by its ideas included, and never as « idées »", async () => {
    const { parts } = await summarize(await code());
    expect(parts).toEqual([
      { kind: "code", chip: "code", code: { kind: "days", count: 3, current: null, ideas: 3 } },
    ]);
  });

  it("counts the projects for a single day", async () => {
    const { parts } = await summarize(await code(), "day");
    expect(parts).toEqual([
      { kind: "code", chip: "code", code: { kind: "projects", count: 2, ideas: 1 } },
    ]);
  });
});

describe("the reading days (026)", () => {
  const book = (n: number, patch: ItemPatch = { status: "reading" }) =>
    item("book", n, `Livre ${n}`, patch);
  const read = (n: number, readOn: string) => buildReadingDay({ bookId: lifeId("1", n), readOn });

  it("counts the days, not the books, finish days included", async () => {
    const summary = await summarize({
      items: [book(1), book(2, { status: "read", finishedOn: "2026-12-03" })],
      readingDays: await Promise.all([read(1, DAY), read(2, DAY), read(1, "2026-12-02")]),
    });
    expect(summary.parts).toEqual([
      { kind: "activity", chip: "book", activity: { kind: "book", count: 1 } },
      { kind: "readingDays", chip: "book", count: 3 },
    ]);
  });

  it("says nothing of them when the only days are finish days", async () => {
    const summary = await summarize({
      items: [book(1, { status: "read", finishedOn: DAY })],
      readingDays: [await read(1, DAY)],
    });
    expect(summary.parts.map(told)).toEqual([["book", 1]]);
  });
});

describe("« Moments forts » (FR-017)", () => {
  const souvenirs = Array.from({ length: 12 }, (_, n) =>
    buildSouvenir({
      id: lifeId("d", n + 1),
      title: `Souvenir ${n + 1}`,
      occurredOn: DAY,
      favourite: n === 11,
      createdAt: `${DAY}T${String(n + 8).padStart(2, "0")}:00:00.000Z`,
    }),
  );
  const rows: Partial<LifeRows> = {
    souvenirs: [...souvenirs, buildSouvenir({ id: lifeId("d", 99), occurredOn: "2026-10-01" })],
    achievements: [
      buildAchievement({ id: lifeId("f", 1), earnedOn: "2026-12-02", title: "Semi-marathon" }),
    ],
    goals: [
      buildGoal({
        id: lifeId("e", 1),
        title: "Un souvenir en décembre",
        startDate: DAY,
        endDate: "2026-12-31",
        metric: "souvenirs",
        targetCount: 1,
      }),
    ],
  };

  it("holds every row of the month, favourites first", async () => {
    const { highlights } = await summarize(rows, "month");
    expect(highlights?.souvenirs).toHaveLength(12);
    expect(highlights?.moreSouvenirs).toBe(0);
    expect(highlights?.souvenirs.slice(0, 2).map((row) => row.title)).toEqual([
      "Souvenir 12",
      "Souvenir 11",
    ]);
    expect(highlights?.achievements.map((row) => row.title)).toEqual(["Semi-marathon"]);
    expect(highlights?.goalsCompleted.map((row) => row.title)).toEqual(["Un souvenir en décembre"]);
  });

  it("shows for a month and a year only", async () => {
    expect((await summarize(rows, "year")).highlights?.souvenirs).toHaveLength(13);
    expect((await summarize(rows, "week")).highlights).toBeNull();
    expect((await summarize(rows, "day")).highlights).toBeNull();
  });

  it("stays out of a month that holds none", async () => {
    expect((await summarize({ items: [film(1)] }, "month")).highlights).toBeNull();
  });
});

describe("the composition summary (022)", () => {
  const composition = (overrides: Partial<MusicCompositionRecapRow>): MusicCompositionRecapRow => ({
    id: lifeId("7", 1),
    title: "Nuit claire",
    status: "in_progress",
    finishedAt: null,
    releasedOn: null,
    deletedAt: null,
    ...overrides,
  });

  it("adds up the period's sessions, and leaves out deleted and future releases", async () => {
    const session = (n: number, date: string, durationMinutes: number | null) => ({
      id: lifeId("8", n),
      compositionId: lifeId("7", 1),
      compositionTitle: "Nuit claire",
      date,
      startedAt: null,
      durationMinutes,
      stage: "mixing" as const,
    });
    const { composition: summary } = await summarize(
      {
        compositions: [
          composition({ releasedOn: DAY }),
          composition({ id: lifeId("7", 2), releasedOn: DAY, deletedAt: `${DAY}T10:00:00.000Z` }),
          composition({ id: lifeId("7", 3), releasedOn: LIFE_TOMORROW }),
        ],
        compositionSessions: [session(1, DAY, 90), session(2, DAY, null), session(3, NOTED_ON, 30)],
      },
      "month",
    );
    expect(summary).toEqual({
      sessions: 2,
      totalMinutes: 90,
      minutesByStage: [{ stage: "mixing", minutes: 90 }],
      finished: [],
      released: [{ id: lifeId("7", 1), title: "Nuit claire", releasedOn: DAY }],
    });
  });

  it("is not a calm period when a track came out, though it has no line", async () => {
    const summary = await summarize({ compositions: [composition({ releasedOn: DAY })] });
    expect(summary.parts).toEqual([]);
    expect(summary.composition?.released).toHaveLength(1);
    expect(summary.empty).toBe(false);
  });
});

describe("a period with nothing (D13)", () => {
  it("is empty, whatever happened before or after it", async () => {
    expect(await summarize({})).toEqual(NOTHING);
    const around = { items: [film(1, "2026-11-20"), film(2, "2026-12-08")] };
    expect(await summarize(around)).toEqual(NOTHING);
  });

  it("is not empty with only a réalisation, though nothing is counted", async () => {
    const summary = await summarize({ achievements: [buildAchievement({ earnedOn: DAY })] });
    expect(summary).toEqual({ ...NOTHING, empty: false });
  });

  it("is not empty with only a goal reached", async () => {
    const goal = buildGoal({
      title: "Un film",
      periodKind: "custom",
      startDate: "2026-11-01",
      endDate: "2026-12-31",
      metric: "movies",
      targetCount: 1,
    });
    const ledger = await load({ goals: [goal], items: [film(1)] });
    const onlyGoal: LifeLedger = {
      ...ledger,
      domainEvents: [],
      days: ledger.days.map((day) => ({
        ...day,
        entries: day.entries.filter((entry) => entry.kind === "goal_completed"),
      })),
    };
    expect(onlyGoal.days.flatMap((day) => day.entries)).toHaveLength(1);
    expect(buildPeriodSummary(onlyGoal, holding("week"))).toEqual({ ...NOTHING, empty: false });
  });

  it("is not empty with only a noted idea", async () => {
    const ledger = await load({ items: [item("idea", 1, "Une idée", { status: "open" })] });
    expect(ledger.days).toEqual([]);
    expect(buildPeriodSummary(ledger, holding("week", NOTED_ON)).empty).toBe(false);
  });
});

describe("the parts add up to the period's counted lines", () => {
  const GRANULARITIES: readonly RecapPeriodGranularity[] = ["day", "week", "month", "year"];

  it.each(Array.from({ length: 25 }, (_, seed) => seed + 1))("history %i", async (seed) => {
    const ledger = await load(await randomLife(seed));
    for (const back of [0, 1, 6, 20, 39]) {
      for (const granularity of GRANULARITIES) {
        const period = holding(granularity, dayBefore(back));
        const { startDate, endDate } = period;
        const { parts, empty } = buildPeriodSummary(ledger, period);
        const inPeriod = (day: string) => day >= startDate && day <= endDate;
        const entries = ledger.days
          .filter(({ date }) => inPeriod(date))
          .flatMap((day) => day.entries);

        // Code counts days (or projects) and reading counts days, so their lines are set apart.
        const apart = entries.filter(
          (entry) =>
            entry.kind === "reading" ||
            (entry.kind === "domain" && entry.achievement.domainId === "code"),
        ).length;
        const counted = [...ledger.counts]
          .filter(([day]) => inPeriod(day))
          .reduce((sum, [, count]) => sum + count, 0);
        const added = parts.reduce((sum, part) => {
          switch (part.kind) {
            case "souvenirs":
              return sum + part.count;
            case "activity":
              return sum + part.activity.count;
            case "code":
              return sum + (part.code.ideas ?? 0);
            case "ideas":
              return sum + part.realized;
            default:
              return sum;
          }
        }, 0);

        const label = `${granularity} ${startDate}`;
        expect(added + apart, label).toBe(counted);
        expect(empty && entries.length > 0, label).toBe(false);
        for (const part of parts) expect(told(part).slice(1), label).not.toEqual([0]);
      }
    }
  });
});
