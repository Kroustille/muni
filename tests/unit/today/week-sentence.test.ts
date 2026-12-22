import { describe, expect, it } from "vitest";

import {
  buildWeekSentence,
  currentWeekRange,
  loadWeekSentence,
  weekActivityKind,
} from "@/application/today/week-sentence";
import { snapshotItemQuery } from "@/application/today/today-use-cases";
import { weekSentenceSegments, weekSentenceText } from "@/components/today/week-sentence-text";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { updateItem } from "@/domain/item";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps, InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";
import type { ReadingDayLine } from "@/application/reading-days/reading-days-query";

function line(domainId: RecapDomainId, extra: Partial<RecapAchievement> = {}): RecapAchievement {
  return {
    domainId,
    occurredOn: "2026-12-08",
    sortInstant: "2026-12-08T12:00:00.000Z",
    title: "x",
    ...extra,
  };
}

const times = (count: number, make: () => RecapAchievement) => Array.from({ length: count }, make);

describe("buildWeekSentence (016 US7 scenario 3, FR-042)", () => {
  it("is null when nothing happened this week (no « 0 » sentence)", () => {
    expect(buildWeekSentence([])).toBeNull();
  });

  it("counts each kind and closes with « Belle semaine. » from three activities", () => {
    const week = buildWeekSentence([
      line("movie"),
      line("movie"),
      line("book"),
      ...times(3, () => line("fitness")),
    ]);
    expect(week).toEqual({
      activities: [
        { kind: "movie", count: 2 },
        { kind: "book", count: 1 },
        { kind: "workout", count: 3 },
      ],
      total: 6,
      closing: true,
    });
  });

  it("does not close a quieter week", () => {
    expect(buildWeekSentence([line("book"), line("recipe")])).toMatchObject({
      total: 2,
      closing: false,
    });
  });

  it("names the three busiest kinds only, read in sentence order", () => {
    const week = buildWeekSentence([
      ...times(4, () => line("plants")),
      ...times(3, () => line("recipe")),
      line("book"),
      ...times(2, () => line("fitness")),
    ]);
    expect(week?.activities).toEqual([
      { kind: "workout", count: 2 },
      { kind: "recipe", count: 3 },
      { kind: "plantCare", count: 4 },
    ]);
    expect(week?.total).toBe(10);
  });

  it("breaks ties with the sentence order", () => {
    const week = buildWeekSentence([line("plants"), line("recipe"), line("book"), line("movie")]);
    expect(week?.activities.map((activity) => activity.kind)).toEqual(["movie", "book", "recipe"]);
  });
});

describe("weekActivityKind", () => {
  it("tells episodes from finished films, and the music line kinds apart", () => {
    expect(weekActivityKind(line("movie"))).toBe("movie");
    expect(weekActivityKind(line("movie", { subtitle: "S1E2" }))).toBe("episode");
    expect(weekActivityKind(line("music_track", { musicLineKind: "listened" }))).toBe("track");
    expect(weekActivityKind(line("music_track", { musicLineKind: "practice_session" }))).toBe(
      "practice",
    );
    expect(weekActivityKind(line("music_track", { musicLineKind: "improvisation" }))).toBe(
      "practice",
    );
    expect(weekActivityKind(line("music_track", { musicLineKind: "composition_finished" }))).toBe(
      "composition",
    );
    expect(weekActivityKind(line("music_track", { musicLineKind: "dj_performed" }))).toBe("djSet");
    expect(weekActivityKind(line("recipe"))).toBe("recipe");
    expect(weekActivityKind(line("plants"))).toBe("plantCare");
  });
});

describe("currentWeekRange", () => {
  it("starts on Monday and ends on Sunday (011 boundaries)", () => {
    expect(currentWeekRange("2026-12-09")).toEqual({
      startDate: "2026-12-07",
      endDate: "2026-12-13",
      timeZone: "Europe/Paris",
    });
    expect(currentWeekRange("2026-12-07").startDate).toBe("2026-12-07");
    // Sunday still belongs to the week that started the Monday before.
    expect(currentWeekRange("2026-12-13").startDate).toBe("2026-12-07");
    expect(currentWeekRange("2026-12-14").startDate).toBe("2026-12-14");
  });
});

describe("loadWeekSentence", () => {
  const workout = (id: string, calendarDate: string): FitnessWorkoutLog => ({
    id,
    status: "completed",
    calendarDate,
    sessionTemplateId: null,
    scheduledSessionId: null,
    title: "Séance",
    startedAt: `${calendarDate}T08:00:00.000Z`,
    completedAt: `${calendarDate}T09:00:00.000Z`,
    catalogVersion: 1,
    loggedExercises: [],
    recovery: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
  });

  it("reads the récap contributors over this week only, Monday to Sunday", async () => {
    const fitnessWorkouts = new InMemoryFitnessWorkoutRepository();
    fitnessWorkouts.seed([
      workout("00000000-0000-4000-8000-0000000000a1", "2026-12-06"), // last Sunday
      workout("00000000-0000-4000-8000-0000000000a2", "2026-12-07"), // Monday
      workout("00000000-0000-4000-8000-0000000000a3", "2026-12-09"),
    ]);
    const items = [
      makeItem({ type: "movie", status: "watched", watchedAt: "2026-12-08" }),
      makeItem({ type: "movie", status: "watched", watchedAt: "2026-12-09" }),
      makeItem({ type: "movie", status: "watched", watchedAt: "2026-12-14" }), // next Monday
      updateItem(makeItem({ type: "book", status: "read" }), {
        fieldsUpdatedAt: { status: "2026-12-08T19:00:00.000Z" },
      }),
    ];
    const deps = { ...createRecapTestDeps({ fitnessWorkouts }), items: snapshotItemQuery(items) };

    const week = await loadWeekSentence(deps, "2026-12-09");

    expect(week).toEqual({
      activities: [
        { kind: "movie", count: 2 },
        { kind: "book", count: 1 },
        { kind: "workout", count: 2 },
      ],
      total: 5,
      closing: true,
    });
  });

  it("ignores books and films added this week but finished long ago or on an unknown day", async () => {
    const addedToday = { status: "2026-12-09T09:00:00.000Z" };
    const items = [
      updateItem(makeItem({ type: "book", status: "read" }), {
        finishedOn: "2019-03-12",
        fieldsUpdatedAt: { ...addedToday, read: addedToday.status },
      }),
      updateItem(makeItem({ type: "book", status: "read" }), {
        finishDateUnknown: true,
        fieldsUpdatedAt: { ...addedToday, read: addedToday.status },
      }),
      updateItem(makeItem({ type: "movie", status: "watched", mediaKind: "film" }), {
        finishDateUnknown: true,
        fieldsUpdatedAt: { ...addedToday, watched: addedToday.status },
      }),
      updateItem(makeItem({ type: "movie", status: "watched", mediaKind: "film" }), {
        watchedAt: "2001-05-04",
        fieldsUpdatedAt: { ...addedToday, watched: addedToday.status },
      }),
    ];
    const deps = { ...createRecapTestDeps(), items: snapshotItemQuery(items) };
    expect(await loadWeekSentence(deps, "2026-12-09")).toBeNull();

    // « Aujourd'hui » still counts this week.
    const readToday = updateItem(makeItem({ type: "book", status: "read" }), {
      finishedOn: "2026-12-09",
      fieldsUpdatedAt: addedToday,
    });
    const withToday = { ...createRecapTestDeps(), items: snapshotItemQuery([...items, readToday]) };
    expect((await loadWeekSentence(withToday, "2026-12-09"))?.activities).toEqual([
      { kind: "book", count: 1 },
    ]);
  });

  it("is null for a week without activity", async () => {
    const items = [makeItem({ type: "book", status: "to_read" })];
    const deps = { ...createRecapTestDeps(), items: snapshotItemQuery(items) };
    expect(await loadWeekSentence(deps, "2026-12-09")).toBeNull();
  });
});

describe("weekSentenceSegments", () => {
  it("writes the spec sentence with bold counts and correct plurals", () => {
    const week = {
      activities: [
        { kind: "movie" as const, count: 2 },
        { kind: "book" as const, count: 1 },
        { kind: "workout" as const, count: 3 },
      ],
      total: 6,
      closing: true,
    };
    expect(weekSentenceText(week)).toBe(
      "2 films vus, 1 livre terminé et 3 séances de sport. Belle semaine.",
    );
    expect(weekSentenceSegments(week)).toEqual([
      { text: "2 films", strong: true },
      { text: " vus, ", strong: false },
      { text: "1 livre", strong: true },
      { text: " terminé et ", strong: false },
      { text: "3 séances", strong: true },
      { text: " de sport. Belle semaine.", strong: false },
    ]);
  });

  it("joins one and two parts, without closing a quiet week", () => {
    expect(
      weekSentenceText({ activities: [{ kind: "recipe", count: 1 }], total: 1, closing: false }),
    ).toBe("1 recette cuisinée.");
    expect(
      weekSentenceText({
        activities: [
          { kind: "episode", count: 1 },
          { kind: "plantCare", count: 1 },
        ],
        total: 2,
        closing: false,
      }),
    ).toBe("1 épisode vu et 1 soin aux plantes.");
  });

  it("has a plural phrase for every kind", () => {
    const kinds = [
      ["movie", "4 films vus."],
      ["episode", "4 épisodes vus."],
      ["book", "4 livres terminés."],
      ["workout", "4 séances de sport."],
      ["recipe", "4 recettes cuisinées."],
      ["track", "4 morceaux écoutés."],
      ["practice", "4 séances de pratique."],
      ["composition", "4 compositions terminées."],
      ["djSet", "4 sets joués."],
      ["plantCare", "4 soins aux plantes."],
    ] as const;
    for (const [kind, sentence] of kinds) {
      expect(weekSentenceText({ activities: [{ kind, count: 4 }], total: 4, closing: false })).toBe(
        sentence,
      );
    }
  });
});

describe("« Ta semaine »: projects advanced (020 FR-025)", () => {
  const code = (project: string, occurredOn = "2026-12-08") =>
    line("code", { occurredOn, title: project, sourceCodeProjectId: project });

  it("maps the code domain to the codeProject part", () => {
    expect(weekActivityKind(code("p1"))).toBe("codeProject");
  });

  it("counts distinct projects in its part and in the total", () => {
    const week = buildWeekSentence([
      code("p1", "2026-12-07"),
      code("p1", "2026-12-08"),
      code("p2", "2026-12-08"),
    ]);
    expect(week).toEqual({
      activities: [{ kind: "codeProject", count: 2 }],
      total: 2,
      closing: false,
    });
    expect(weekSentenceText(week!)).toBe("2 projets avancés.");
  });

  it("reads after plant care, and counts toward « Belle semaine. »", () => {
    const week = buildWeekSentence([line("plants"), code("p1"), line("book"), line("book")]);
    expect(week?.activities.map((activity) => activity.kind)).toEqual([
      "book",
      "plantCare",
      "codeProject",
    ]);
    expect(week?.total).toBe(4);
    expect(weekSentenceText(week!)).toBe(
      "2 livres terminés, 1 soin aux plantes et 1 projet avancé. Belle semaine.",
    );
  });
});

describe("« Ta semaine »: reading days (026 FR-016, FR-017)", () => {
  it("adds the part after « livre terminé », in the sentence order", () => {
    const week = buildWeekSentence([line("book"), ...times(2, () => line("fitness"))], 5);
    expect(week).toEqual({
      activities: [
        { kind: "book", count: 1 },
        { kind: "readingDay", count: 5 },
        { kind: "workout", count: 2 },
      ],
      total: 8,
      closing: true,
    });
    expect(weekSentenceText(week!)).toBe(
      "1 livre terminé, 5 jours de lecture et 2 séances de sport. Belle semaine.",
    );
  });

  it("follows the three-part rule: the least busy kind goes, reading days included", () => {
    const busy = [
      ...times(3, () => line("movie")),
      ...times(2, () => line("fitness")),
      ...times(4, () => line("recipe")),
    ];
    const kinds = (readingDays: number) =>
      buildWeekSentence(busy, readingDays)?.activities.map((activity) => activity.kind);
    expect(kinds(1)).toEqual(["movie", "workout", "recipe"]);
    expect(kinds(5)).toEqual(["movie", "readingDay", "recipe"]);
  });

  it("leaves the part out at 0, and says nothing of a week without anything", () => {
    expect(buildWeekSentence([line("book")], 0)).toEqual(buildWeekSentence([line("book")]));
    expect(buildWeekSentence([], 0)).toBeNull();
  });

  it("speaks for a week with reading days only", () => {
    expect(weekSentenceText(buildWeekSentence([], 1)!)).toBe("1 jour de lecture.");
    expect(weekSentenceText(buildWeekSentence([], 3)!)).toBe("3 jours de lecture. Belle semaine.");
  });

  it("never takes a book finished for a reading day", () => {
    expect(weekActivityKind(line("book"))).toBe("book");
  });

  describe("loadWeekSentence", () => {
    const deps = () => ({ ...createRecapTestDeps(), items: snapshotItemQuery([]) });
    const read = (bookId: string, day: string, finished = false): ReadingDayLine => ({
      bookId,
      title: bookId,
      day,
      page: null,
      finished,
    });
    const load = (lines: ReadingDayLine[]) =>
      loadWeekSentence(deps(), "2026-12-09", "Europe/Paris", { list: async () => lines });

    it("counts distinct days of this week only, two books on one evening being one day", async () => {
      const ranges: unknown[] = [];
      const week = await loadWeekSentence(deps(), "2026-12-09", "Europe/Paris", {
        list: async (range) => {
          ranges.push(range);
          return [read("a", "2026-12-07"), read("a", "2026-12-08"), read("b", "2026-12-08")];
        },
      });
      expect(ranges).toEqual([
        expect.objectContaining({ startDate: "2026-12-07", endDate: "2026-12-13" }),
      ]);
      expect(week?.activities).toEqual([{ kind: "readingDay", count: 2 }]);
    });

    it("leaves the part out when the only reading days are finish days", async () => {
      expect(await load([read("a", "2026-12-08", true)])).toBeNull();
    });
  });
});
