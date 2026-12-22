import { describe, expect, it, vi } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import {
  ALL_TIMELINE_FILTER,
  createTimelineUseCases,
  groupTimelineDays,
  isAllTimelineFilter,
  monthKey,
  parseMonthKey,
  parseTimelineFilter,
  previousMonth,
  type TimelineDeps,
  type TimelineEntry,
  type TimelineFilter,
} from "@/application/memories-growth/timeline";
import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import { updateItem, type Item } from "@/domain/item";
import type { RecapAchievement } from "@/domain/recap";
import type { Souvenir } from "@/domain/souvenir";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import type { ReadingDay } from "@/domain/reading-day";
import { buildReadingDay, insightsOnlyDay, memoryReadingDayStore } from "../reading-days/fixtures";
import { buildAchievement, buildSouvenir } from "./fixtures";

/** 2026-12-09 at noon in Paris. */
const NOW = Date.UTC(2026, 11, 9, 11, 0, 0);

class MemoryStore<T extends { id: string; deletedAt: string | null }> implements Pick<
  SyncedLocalStore<T>,
  "list" | "subscribe"
> {
  readonly listeners = new Set<() => void>();
  constructor(public rows: T[] = []) {}
  async list(includeDeleted = false) {
    return includeDeleted ? [...this.rows] : this.rows.filter((row) => row.deletedAt === null);
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

let uuidCounter = 0;
const uuid = (): string =>
  `a0000000-0000-4000-8000-${String((uuidCounter += 1)).padStart(12, "0")}`;

function souvenir(occurredOn: string, overrides: Partial<Souvenir> = {}): Souvenir {
  return buildSouvenir({ id: uuid(), occurredOn, title: `Souvenir ${occurredOn}`, ...overrides });
}

function readBook(title: string, readAt: string): Item {
  return updateItem(makeItem({ type: "book", status: "read", title }), {
    fieldsUpdatedAt: { read: readAt },
  });
}

async function setup(
  options: {
    souvenirs?: Souvenir[];
    achievements?: Achievement[];
    items?: Item[];
    extra?: Partial<TimelineDeps>;
  } = {},
) {
  const recapDeps = createRecapTestDeps();
  for (const item of options.items ?? []) await recapDeps.items.put(item, { enqueue: false });
  const souvenirs = new MemoryStore(options.souvenirs ?? []);
  const achievements = new MemoryStore(options.achievements ?? []);
  const timeline = createTimelineUseCases({
    souvenirs,
    achievements,
    domainEvents: createDomainEventsQuery(recapDeps),
    items: recapDeps.items,
    now: () => NOW,
    ...options.extra,
  });
  return { timeline, recapDeps, souvenirs, achievements };
}

const titles = (days: { entries: TimelineEntry[] }[]): string[] =>
  days.flatMap((day) =>
    day.entries.map((entry) => (entry.kind === "domain" ? entry.achievement.title : entry.title)),
  );

describe("listTimelineMonth", () => {
  it("mixes souvenirs and domain events of the month, grouped by day, newest first", async () => {
    const { timeline } = await setup({
      souvenirs: [souvenir("2026-11-08", { title: "Concert au Zénith", body: "On a chanté." })],
      items: [readBook("L'Anomalie", "2026-11-04T18:00:00.000Z")],
    });

    const month = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });

    expect(month.days.map((day) => day.date)).toEqual(["2026-11-08", "2026-11-04"]);
    expect(titles(month.days)).toEqual(["Concert au Zénith", "L'Anomalie"]);
    const [first] = month.days[0]!.entries;
    expect(first).toMatchObject({ kind: "souvenir", body: "On a chanté.", favourite: false });
    const book = month.days[1]!.entries[0]!;
    expect(book.kind === "domain" && book.achievement.domainId).toBe("book");
    expect(book.kind === "domain" && book.item?.title).toBe("L'Anomalie");
  });

  it("keeps only the requested month, clamped to today", async () => {
    const { timeline } = await setup({
      souvenirs: [
        souvenir("2026-12-01"),
        souvenir("2026-11-30"),
        // Synced from a device with a clock ahead: never shown before its day.
        souvenir("2026-12-20"),
      ],
    });

    const december = await timeline.listTimelineMonth({
      year: 2026,
      month: 12,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(december.days.map((day) => day.date)).toEqual(["2026-12-01"]);

    const future = await timeline.listTimelineMonth({
      year: 2027,
      month: 1,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(future.days).toEqual([]);
    expect(future.hasEarlier).toBe(true);
  });

  it("orders a day: souvenirs (newest first), réalisations, goals, then domain lines by instant", async () => {
    const completedGoals = vi.fn(async () => [
      { goalId: "g1", title: "20 livres en 2026", completedOn: "2026-11-04" },
    ]);
    const { timeline } = await setup({
      souvenirs: [
        souvenir("2026-11-04", { title: "Pique-nique", createdAt: "2026-11-04T10:00:00.000Z" }),
        souvenir("2026-11-04", { title: "Dîner", createdAt: "2026-11-04T20:00:00.000Z" }),
      ],
      achievements: [
        buildAchievement({ id: uuid(), title: "10 livres lus", earnedOn: "2026-11-04" }),
      ],
      items: [
        readBook("Matin", "2026-11-04T07:00:00.000Z"),
        readBook("Soir", "2026-11-04T19:00:00.000Z"),
      ],
      extra: { completedGoals },
    });

    const month = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });

    expect(month.days).toHaveLength(1);
    expect(month.days[0]!.entries.map((entry) => entry.kind)).toEqual([
      "souvenir",
      "souvenir",
      "achievement",
      "goal_completed",
      "domain",
      "domain",
    ]);
    expect(titles(month.days)).toEqual([
      "Dîner",
      "Pique-nique",
      "10 livres lus",
      "20 livres en 2026",
      "Soir",
      "Matin",
    ]);
    expect(completedGoals).toHaveBeenCalledWith({ startDate: "0001-01-01", endDate: "2026-11-30" });
  });

  it("applies the filter to every source", async () => {
    const options = {
      souvenirs: [souvenir("2026-11-08", { title: "Concert" })],
      achievements: [
        buildAchievement({ id: uuid(), title: "Premier livre lu", earnedOn: "2026-11-05" }),
      ],
      items: [
        readBook("L'Anomalie", "2026-11-04T18:00:00.000Z"),
        updateItem(makeItem({ type: "recipe", title: "Tarte tatin" }), {
          cookedDates: ["2026-11-02"],
        }),
      ],
    };
    const { timeline } = await setup(options);
    const list = (filter: TimelineFilter) =>
      timeline.listTimelineMonth({ year: 2026, month: 11, filter }).then((m) => titles(m.days));

    expect(await list({ souvenirs: true, achievements: false, goals: false, domains: [] })).toEqual(
      ["Concert"],
    );
    expect(
      await list({ souvenirs: true, achievements: false, goals: false, domains: ["book"] }),
    ).toEqual(["Concert", "L'Anomalie"]);
    expect(
      await list({ souvenirs: false, achievements: true, goals: false, domains: ["recipe"] }),
    ).toEqual(["Premier livre lu", "Tarte tatin"]);
  });

  it("is derived: deleted souvenirs and books no longer read disappear", async () => {
    const book = readBook("L'Anomalie", "2026-11-04T18:00:00.000Z");
    const kept = souvenir("2026-11-08", { title: "Gardé" });
    const removed = souvenir("2026-11-09", { title: "Supprimé" });
    const { timeline, recapDeps, souvenirs } = await setup({
      souvenirs: [kept, removed],
      items: [book],
    });
    const list = () =>
      timeline
        .listTimelineMonth({ year: 2026, month: 11, filter: ALL_TIMELINE_FILTER })
        .then((m) => titles(m.days));
    expect(await list()).toEqual(["Supprimé", "Gardé", "L'Anomalie"]);

    souvenirs.rows = [kept, { ...removed, deletedAt: "2026-11-10T10:00:00.000Z" }];
    await recapDeps.items.put(updateItem(book, { status: "reading" }), { enqueue: false });

    expect(await list()).toEqual(["Gardé"]);
  });

  it("drops deleted réalisations and leaves item null for lines that are not items", async () => {
    const workouts = createRecapTestDeps().fitnessWorkouts;
    await workouts.upsert({
      id: "00000000-0000-4000-8000-0000000000aa",
      status: "completed",
      calendarDate: "2026-11-12",
      sessionTemplateId: null,
      scheduledSessionId: null,
      title: "Course",
      startedAt: "2026-11-12T08:00:00.000Z",
      completedAt: "2026-11-12T09:00:00.000Z",
      catalogVersion: 1,
      loggedExercises: [],
      recovery: null,
      deletedAt: null,
      fieldsUpdatedAt: {},
    });
    const recapDeps = createRecapTestDeps({ fitnessWorkouts: workouts });
    const timeline = createTimelineUseCases({
      souvenirs: new MemoryStore<Souvenir>(),
      achievements: new MemoryStore([
        buildAchievement({
          id: uuid(),
          earnedOn: "2026-11-13",
          deletedAt: "2026-11-14T00:00:00.000Z",
        }),
      ]),
      domainEvents: createDomainEventsQuery(recapDeps),
      now: () => NOW,
    });

    const month = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });

    expect(month.days).toHaveLength(1);
    expect(month.days[0]!.entries[0]).toMatchObject({ kind: "domain", item: null });
  });

  it("reports earlier history (filter applied) and the month to load next, skipping gaps", async () => {
    const { timeline } = await setup({
      souvenirs: [souvenir("2026-11-08"), souvenir("2026-03-15"), souvenir("2025-07-01")],
      items: [readBook("Ancien", "2024-02-10T10:00:00.000Z")],
    });

    const november = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(november.hasEarlier).toBe(true);
    expect(november.earlierMonth).toEqual({ year: 2026, month: 3 });
    expect(november.earliestDate).toBe("2024-02-10");

    const souvenirsOnly = { souvenirs: true, achievements: false, goals: false, domains: [] };
    const july = await timeline.listTimelineMonth({ year: 2025, month: 7, filter: souvenirsOnly });
    expect(july.hasEarlier).toBe(false);
    expect(july.earlierMonth).toBeNull();
    expect(july.earliestDate).toBe("2025-07-01");

    const allJuly = await timeline.listTimelineMonth({
      year: 2025,
      month: 7,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(allJuly.earlierMonth).toEqual({ year: 2024, month: 2 });
  });

  it("has nothing earlier and no earliest day on an empty account", async () => {
    const { timeline } = await setup();
    const month = await timeline.listTimelineMonth({
      year: 2026,
      month: 12,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(month).toEqual({
      year: 2026,
      month: 12,
      days: [],
      hasEarlier: false,
      earlierMonth: null,
      earliestDate: null,
    });
  });

  it("uses the requested time zone for calendar days", async () => {
    // 23:30 UTC on 31 Oct is already 1 Nov in Paris.
    const { timeline } = await setup({ items: [readBook("Minuit", "2026-10-31T23:30:00.000Z")] });
    const paris = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });
    const utc = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
      timeZone: "UTC",
    });
    expect(paris.days.map((day) => day.date)).toEqual(["2026-11-01"]);
    expect(utc.days).toEqual([]);
  });

  it("does not ask the récap contributors anything when no domain is selected", async () => {
    const list = vi.fn(async (): Promise<RecapAchievement[]> => []);
    const timeline = createTimelineUseCases({
      souvenirs: new MemoryStore<Souvenir>(),
      achievements: new MemoryStore<Achievement>(),
      domainEvents: { list },
      now: () => NOW,
    });
    await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: { souvenirs: true, achievements: true, goals: true, domains: [] },
    });
    expect(list).not.toHaveBeenCalled();
  });

  it("today() follows the configured time zone", async () => {
    const lateEvening = Date.UTC(2026, 11, 9, 23, 30);
    const timeline = createTimelineUseCases({
      souvenirs: new MemoryStore<Souvenir>(),
      achievements: new MemoryStore<Achievement>(),
      domainEvents: { list: async () => [] },
      now: () => lateEvening,
    });
    expect(timeline.today()).toBe("2026-12-10");
  });
});

describe("remembered filter", () => {
  it("loads « Tout » until a filter is saved, then the saved one", async () => {
    let stored: unknown;
    const device = {
      getTimelineFilter: async () => stored,
      setTimelineFilter: async (value: unknown) => {
        stored = value;
      },
    };
    const { timeline } = await setup({ extra: { device } });
    expect(await timeline.loadFilter()).toEqual(ALL_TIMELINE_FILTER);

    const souvenirsOnly = { souvenirs: true, achievements: false, goals: false, domains: [] };
    await timeline.saveFilter(souvenirsOnly);
    expect(stored).toEqual(souvenirsOnly);
    expect(await timeline.loadFilter()).toEqual(souvenirsOnly);
  });

  it("falls back to « Tout » without a device store", async () => {
    const { timeline } = await setup();
    await timeline.saveFilter({ souvenirs: false, achievements: false, goals: false, domains: [] });
    expect(await timeline.loadFilter()).toEqual(ALL_TIMELINE_FILTER);
  });
});

describe("subscribe", () => {
  it("relays changes from souvenirs, réalisations and extra sources, until unsubscribed", async () => {
    const extraListeners = new Set<() => void>();
    const { timeline, souvenirs, achievements } = await setup({
      extra: {
        subscriptions: [
          (listener) => {
            extraListeners.add(listener);
            return () => extraListeners.delete(listener);
          },
        ],
      },
    });
    const listener = vi.fn();
    const unsubscribe = timeline.subscribe(listener);

    for (const notify of [...souvenirs.listeners, ...achievements.listeners, ...extraListeners]) {
      notify();
    }
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    expect(souvenirs.listeners.size + achievements.listeners.size + extraListeners.size).toBe(0);
  });
});

describe("timeline helpers", () => {
  it("groups entries by day, newest first", () => {
    const entry = (occurredOn: string, title: string): TimelineEntry => ({
      kind: "achievement",
      occurredOn,
      achievementId: title,
      title,
    });
    const days = groupTimelineDays([
      entry("2026-11-02", "b"),
      entry("2026-11-09", "c"),
      entry("2026-11-02", "a"),
    ]);
    expect(
      days.map((day) => [day.date, day.entries.map((e) => e.kind === "achievement" && e.title)]),
    ).toEqual([
      ["2026-11-09", ["c"]],
      ["2026-11-02", ["a", "b"]],
    ]);
  });

  it("puts realised ideas between the domain lines and reading, newest first (027)", () => {
    const idea = (title: string, sortInstant: string): TimelineEntry => ({
      kind: "idea_realized",
      occurredOn: "2026-11-04",
      sortInstant,
      ideaId: title,
      title,
      project: null,
    });
    const film: TimelineEntry = {
      kind: "domain",
      occurredOn: "2026-11-04",
      sortInstant: "2026-11-04T08:00:00.000Z",
      item: null,
      achievement: {
        domainId: "movie",
        occurredOn: "2026-11-04",
        sortInstant: "2026-11-04T08:00:00.000Z",
        title: "Film",
      },
    };
    const [day] = groupTimelineDays([
      { kind: "reading", occurredOn: "2026-11-04", bookId: "b", title: "Dune", page: null },
      idea("Zoé", "2026-11-04T10:00:00.000Z"),
      idea("Bébé", "2026-11-04T10:00:00.000Z"),
      idea("Tardive", "2026-11-04T20:00:00.000Z"),
      film,
    ]);
    expect(
      day!.entries.map((entry) => ("title" in entry ? entry.title : entry.achievement.title)),
    ).toEqual(["Film", "Tardive", "Bébé", "Zoé", "Dune"]);
  });

  it("reads and writes month keys", () => {
    expect(monthKey({ year: 2026, month: 3 })).toBe("2026-03");
    expect(parseMonthKey("2026-03")).toEqual({ year: 2026, month: 3 });
    expect(parseMonthKey("2026-03-14")).toEqual({ year: 2026, month: 3 });
    expect(parseMonthKey("2026-13")).toBeNull();
    expect(parseMonthKey("mars")).toBeNull();
    expect(parseMonthKey(null)).toBeNull();
    expect(previousMonth({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 });
    expect(previousMonth({ year: 2026, month: 7 })).toEqual({ year: 2026, month: 6 });
  });

  it("validates a stored filter and recognises « Tout »", () => {
    const stored = {
      souvenirs: true,
      achievements: false,
      goals: false,
      domains: ["plants", "book", "x"],
    };
    expect(parseTimelineFilter(stored)).toEqual({
      souvenirs: true,
      achievements: false,
      goals: false,
      domains: ["book", "plants"],
    });
    expect(parseTimelineFilter(undefined)).toBe(ALL_TIMELINE_FILTER);
    expect(parseTimelineFilter({ souvenirs: "yes", domains: [] })).toBe(ALL_TIMELINE_FILTER);
    expect(parseTimelineFilter({ souvenirs: true, achievements: true, goals: true })).toBe(
      ALL_TIMELINE_FILTER,
    );
    expect(isAllTimelineFilter(ALL_TIMELINE_FILTER)).toBe(true);
    expect(isAllTimelineFilter(parseTimelineFilter(stored))).toBe(false);
  });
});

describe("code project lines in the fil de vie (020 FR-027)", () => {
  async function codeTimeline() {
    const recapDeps = createRecapTestDeps({
      codeProjects: {
        async listProgressInRange(from, to) {
          return [
            {
              id: "c1",
              projectId: "p1",
              projectName: "Carnet",
              progressOn: "2026-11-06",
              note: "Import des recettes",
              parentDeleted: false,
            },
            {
              id: "c2",
              projectId: "p2",
              projectName: "Supprimé",
              progressOn: "2026-11-06",
              note: null,
              parentDeleted: true,
            },
          ].filter((row) => row.progressOn >= from && row.progressOn <= to);
        },
      },
    });
    await recapDeps.items.put(readBook("L'Anomalie", "2026-11-04T18:00:00.000Z"), {
      enqueue: false,
    });
    return createTimelineUseCases({
      souvenirs: new MemoryStore<Souvenir>(),
      achievements: new MemoryStore<Achievement>(),
      domainEvents: createDomainEventsQuery(recapDeps),
      items: recapDeps.items,
      now: () => NOW,
    });
  }

  it("shows a line per day of code, and the « Code » filter keeps only them", async () => {
    const timeline = await codeTimeline();
    const all = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: ALL_TIMELINE_FILTER,
    });
    expect(titles(all.days)).toEqual(["Carnet", "L'Anomalie"]);
    const line = all.days[0]!.entries[0]!;
    expect(line.kind === "domain" && line.achievement).toMatchObject({
      domainId: "code",
      subtitle: "Import des recettes",
      deepLinkHref: "/projects/p1",
    });

    const onlyCode = await timeline.listTimelineMonth({
      year: 2026,
      month: 11,
      filter: { souvenirs: false, achievements: false, goals: false, domains: ["code"] },
    });
    expect(titles(onlyCode.days)).toEqual(["Carnet"]);
  });

  it("reads a filter saved with every domain of an earlier version as every domain", () => {
    const before020 = ["book", "movie", "music_track", "recipe", "fitness", "plants"];
    expect(
      parseTimelineFilter({ souvenirs: true, achievements: true, goals: true, domains: before020 }),
    ).toEqual(ALL_TIMELINE_FILTER);
    expect(
      isAllTimelineFilter(
        parseTimelineFilter({
          souvenirs: true,
          achievements: true,
          goals: true,
          domains: before020,
        }),
      ),
    ).toBe(true);
    // Souvenirs off but every domain: the new domain is in, souvenirs stay off.
    expect(
      parseTimelineFilter({
        souvenirs: false,
        achievements: true,
        goals: true,
        domains: before020,
      }).domains,
    ).toContain("code");
    // A narrower choice stays as it was.
    expect(
      parseTimelineFilter({
        souvenirs: true,
        achievements: true,
        goals: true,
        domains: ["book", "plants"],
      }).domains,
    ).toEqual(["book", "plants"]);
  });
});

describe("reading days in the fil de vie (026 FR-013, FR-015)", () => {
  const rose = makeItem({ type: "book", status: "reading", title: "Le Nom de la rose" });
  const dune = makeItem({ type: "book", status: "reading", title: "Dune" });

  async function readingTimeline(
    rows: Promise<ReadingDay>[],
    options: { items?: Item[]; souvenirs?: Souvenir[] } = {},
  ) {
    const recapDeps = createRecapTestDeps();
    for (const item of [rose, dune, ...(options.items ?? [])]) {
      await recapDeps.items.put(item, { enqueue: false });
    }
    const days = memoryReadingDayStore(await Promise.all(rows));
    const readingDays = createReadingDaysQuery({ items: recapDeps.items, days });
    const list = vi.spyOn(readingDays, "list");
    const timeline = createTimelineUseCases({
      souvenirs: new MemoryStore(options.souvenirs ?? []),
      achievements: new MemoryStore<Achievement>(),
      domainEvents: createDomainEventsQuery(recapDeps),
      items: recapDeps.items,
      readingDays,
      now: () => NOW,
    });
    const month = (year: number, value: number, filter = ALL_TIMELINE_FILTER) =>
      timeline.listTimelineMonth({ year, month: value, filter });
    return { timeline, month, list, days };
  }

  it("shows one line per book and day, after the day's other lines", async () => {
    const { month } = await readingTimeline(
      [
        buildReadingDay({ bookId: rose.id, readOn: "2026-11-04", page: 212 }),
        buildReadingDay({ bookId: dune.id, readOn: "2026-11-04" }),
        buildReadingDay({ bookId: rose.id, readOn: "2026-11-05", page: 230 }),
      ],
      {
        items: [readBook("L'Anomalie", "2026-11-04T18:00:00.000Z")],
        souvenirs: [souvenir("2026-11-04", { title: "Concert" })],
      },
    );
    const { days } = await month(2026, 11);
    expect(titles(days)).toEqual([
      "Le Nom de la rose",
      "Concert",
      "L'Anomalie",
      "Dune",
      "Le Nom de la rose",
    ]);
    expect(days[1]!.entries.slice(2)).toEqual([
      { kind: "reading", occurredOn: "2026-11-04", bookId: dune.id, title: "Dune", page: null },
      {
        kind: "reading",
        occurredOn: "2026-11-04",
        bookId: rose.id,
        title: "Le Nom de la rose",
        page: 212,
      },
    ]);
  });

  it("belongs to the « Livres » chip, and is not even read without it", async () => {
    const { month, list } = await readingTimeline([
      buildReadingDay({ bookId: rose.id, readOn: "2026-11-04" }),
    ]);
    const only = (domains: TimelineFilter["domains"]) => ({
      souvenirs: true,
      achievements: true,
      goals: true,
      domains,
    });
    expect((await month(2026, 11, only(["movie"]))).days).toEqual([]);
    expect((await month(2026, 11, only([]))).days).toEqual([]);
    expect(list).not.toHaveBeenCalled();
    expect(titles((await month(2026, 11, only(["book"]))).days)).toEqual(["Le Nom de la rose"]);
  });

  it("shows only « Livre terminé » for a book finished on a day it was also read", async () => {
    const finished = updateItem(makeItem({ type: "book", status: "read", title: "Fini" }), {
      finishedOn: "2026-11-04",
    });
    const { month } = await readingTimeline(
      [
        buildReadingDay({ bookId: finished.id, readOn: "2026-11-03", page: 480 }),
        buildReadingDay({ bookId: finished.id, readOn: "2026-11-04", page: 500 }),
      ],
      { items: [finished] },
    );
    const { days } = await month(2026, 11);
    expect(days.map((day) => [day.date, day.entries.map((entry) => entry.kind)])).toEqual([
      ["2026-11-04", ["domain"]],
      ["2026-11-03", ["reading"]],
    ]);
  });

  it("finds an earlier month through a reading day alone", async () => {
    const { month } = await readingTimeline([
      buildReadingDay({ bookId: rose.id, readOn: "2026-11-04" }),
      buildReadingDay({ bookId: rose.id, readOn: "2026-03-15" }),
    ]);
    expect(await month(2026, 11)).toMatchObject({
      hasEarlier: true,
      earlierMonth: { year: 2026, month: 3 },
      earliestDate: "2026-03-15",
    });
  });

  it("shows nothing for a day after today, nor for one kept for the statistics alone", async () => {
    const { month } = await readingTimeline([
      buildReadingDay({ bookId: rose.id, readOn: "2026-12-10" }),
      insightsOnlyDay({ bookId: rose.id, readOn: "2026-12-01" }),
    ]);
    expect(await month(2026, 12)).toMatchObject({ days: [], hasEarlier: false });
  });

  it("refreshes when a reading day changes, until unsubscribed", async () => {
    const { timeline, days } = await readingTimeline([]);
    const listener = vi.fn();
    const unsubscribe = timeline.subscribe(listener);
    const row = await buildReadingDay({ bookId: rose.id });
    await days.write([{ id: row.id, apply: () => row }]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await days.write([{ id: row.id, apply: () => row }]);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
