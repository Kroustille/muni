import { afterEach, describe, expect, it, vi } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import {
  createLifeLedger,
  isCountedEntry,
  timelineEntryKey,
  type LifeLedger,
  type LifeLedgerDeps,
} from "@/application/memories-growth/life-ledger";
import type { TimelineEntry } from "@/application/memories-growth/timeline";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import { newItem, updateItem, type ItemPatch } from "@/domain/item";
import { buildProgress, buildProject } from "../code-projects/fixtures";
import { buildReadingDay, stampAt } from "../reading-days/fixtures";
import { buildAchievement, buildGoal, buildSouvenir } from "./fixtures";
import {
  createLife,
  dayBefore,
  emptyLife,
  fiveYears,
  LIFE_TODAY,
  LIFE_TOMORROW,
  LIFE_ZONE,
  lifeId,
  randomLife,
  seededYear,
  type Life,
  type LifeRows,
} from "./life-fixtures";

/**
 * 027 T2707 (FR-005 to FR-007, SC-001): one read of the device's history, every line up to today,
 * and a day's number that is the count of its counted lines.
 */

const ALL_TIME = { startDate: "0001-01-01", endDate: LIFE_TODAY };
const DAY = "2026-12-01";
const DELETED_AT = "2026-12-02T10:00:00.000Z";

const ledgerOf = (life: Life, overrides: Partial<LifeLedgerDeps> = {}) =>
  createLifeLedger({
    recap: life.recap,
    items: life.items,
    souvenirs: life.souvenirs,
    achievements: life.achievements,
    completedGoals: (range, sources) => life.goalUseCases.listCompleted(range, sources),
    readingDays: (items) => createReadingDaysQuery({ items, days: life.readingDayStore }),
    now: life.now,
    ...overrides,
  });

const load = async (rows: Partial<LifeRows>) =>
  ledgerOf(await createLife({ ...emptyLife(), ...rows })).load();

const titleOf = (entry: TimelineEntry) =>
  entry.kind === "domain" ? entry.achievement.title : entry.title;
const lines = (ledger: LifeLedger, date = DAY) =>
  (ledger.days.find((day) => day.date === date)?.entries ?? []).map((entry) => [
    entry.kind,
    titleOf(entry),
  ]);
const everyEntry = (ledger: LifeLedger) => ledger.days.flatMap((day) => day.entries);

const item = (n: number, type: "book" | "movie", title: string, patch: ItemPatch) =>
  updateItem(
    newItem({ id: lifeId("1", n), type, title, createdAt: "2026-11-01T10:00:00.000Z" }),
    patch,
  );
const book = (n: number, title: string, patch: ItemPatch = {}) =>
  item(n, "book", title, { status: "reading", ...patch });

function idea(n: number, title: string, patch: ItemPatch = {}) {
  const stamp = stampAt(`${DAY}T08:00:00.000Z`);
  const created = {
    id: lifeId("5", n),
    title,
    notes: title,
    createdAt: "2026-11-01T10:00:00.000Z",
  };
  return updateItem(newItem({ ...created, type: "idea" }), {
    status: "realized",
    realizedOn: DAY,
    fieldsUpdatedAt: { status: stamp, realizedOn: stamp },
    ...patch,
  });
}

const MUNI = lifeId("c", 1);
const muni = buildProject({ id: MUNI, name: "Muni" });

afterEach(() => vi.restoreAllMocks());

describe("what becomes a line, and what counts (FR-005)", () => {
  it("counts what was lived, but neither the réalisations nor the goals reached", async () => {
    const ledger = await load({
      souvenirs: [buildSouvenir({ occurredOn: DAY, title: "Concert" })],
      achievements: [buildAchievement({ earnedOn: DAY, title: "Semi-marathon" })],
      goals: [
        buildGoal({
          title: "Un film en décembre",
          startDate: DAY,
          endDate: "2026-12-31",
          metric: "movies",
          targetCount: 1,
        }),
      ],
      items: [
        item(1, "movie", "Perfect Days", {
          status: "watched",
          mediaKind: "film",
          watchedAt: DAY,
        }),
        idea(1, "Planter un cerisier"),
        book(2, "Le Nom de la rose"),
      ],
      readingDays: [await buildReadingDay({ bookId: lifeId("1", 2), readOn: DAY, page: 120 })],
    });

    // Also the order inside a day.
    expect(lines(ledger)).toEqual([
      ["souvenir", "Concert"],
      ["achievement", "Semi-marathon"],
      ["goal_completed", "Un film en décembre"],
      ["domain", "Perfect Days"],
      ["idea_realized", "Planter un cerisier"],
      ["reading", "Le Nom de la rose"],
    ]);
    expect(everyEntry(ledger).map(isCountedEntry)).toEqual([true, false, false, true, true, true]);
    expect([...ledger.counts]).toEqual([[DAY, 4]]);
    expect(ledger.today).toBe(LIFE_TODAY);
  });

  it("gives no number to a day with only a réalisation", async () => {
    const ledger = await load({ achievements: [buildAchievement({ earnedOn: DAY })] });
    expect(ledger.days.map((day) => day.date)).toEqual([DAY]);
    expect(ledger.counts.has(DAY)).toBe(false);
  });

  it("carries the item behind a line, for its cover and its rating", async () => {
    const read = book(1, "L'Anomalie", { status: "read", finishedOn: DAY });
    const [entry] = everyEntry(await load({ items: [read] }));
    expect(entry).toMatchObject({ kind: "domain", item: { id: read.id, title: "L'Anomalie" } });
  });

  it("counts once a book finished on a day it was also read", async () => {
    const ledger = await load({
      items: [book(1, "L'Anomalie", { status: "read", finishedOn: DAY })],
      readingDays: [
        await buildReadingDay({ bookId: lifeId("1", 1), readOn: DAY, page: 320 }),
        await buildReadingDay({ bookId: lifeId("1", 1), readOn: "2026-11-30", page: 200 }),
      ],
    });
    expect(lines(ledger)).toEqual([["domain", "L'Anomalie"]]);
    expect(lines(ledger, "2026-11-30")).toEqual([["reading", "L'Anomalie"]]);
    expect([...ledger.counts]).toEqual([
      [DAY, 1],
      ["2026-11-30", 1],
    ]);
    // The summary still needs the finish day.
    expect(ledger.readingDays.map((line) => [line.day, line.finished])).toEqual([
      ["2026-11-30", false],
      [DAY, true],
    ]);
  });

  it("leaves out what was deleted, and an idea noted, reopened or archived", async () => {
    const deletedAt = DELETED_AT;
    const ledger = await load({
      souvenirs: [buildSouvenir({ occurredOn: DAY, deletedAt })],
      achievements: [buildAchievement({ earnedOn: DAY, deletedAt })],
      items: [
        book(1, "Supprimé", { status: "read", finishedOn: DAY, deletedAt }),
        idea(1, "Supprimée", { deletedAt }),
        idea(2, "Rouverte", { status: "open" }),
        idea(3, "Archivée", { status: "archived" }),
      ],
      readingDays: [await buildReadingDay({ bookId: lifeId("1", 1), readOn: "2026-11-30" })],
    });
    expect(ledger.days).toEqual([]);
    expect(ledger.counts.size).toBe(0);
    expect([ledger.souvenirs, ledger.achievements, ledger.readingDays]).toEqual([[], [], []]);
    // Noted, still: « 2 idées notées ».
    expect(ledger.freeIdeas.map((entry) => [entry.title, entry.realizedOn])).toEqual([
      ["Rouverte", null],
      ["Archivée", null],
    ]);
  });
});

describe("days of code and their ideas (FR-006)", () => {
  const recordedDay = (overrides = {}) =>
    buildProgress({ projectId: MUNI, progressOn: DAY, ...overrides });
  const ofMuni = (n: number, title: string) => idea(n, title, { projectId: MUNI });

  it("counts a recorded day once", async () => {
    const ledger = await load({ projects: [muni], progress: [await recordedDay()] });
    expect(lines(ledger)).toEqual([["domain", "Muni"]]);
    expect(ledger.counts.get(DAY)).toBe(1);
  });

  it("adds each idea realised on a recorded day", async () => {
    const ledger = await load({
      projects: [muni],
      progress: [await recordedDay()],
      items: [ofMuni(1, "Export CSV"), ofMuni(2, "Tri par date")],
    });
    expect(lines(ledger)).toEqual([
      ["domain", "Muni"],
      ["idea_realized", "Export CSV"],
      ["idea_realized", "Tri par date"],
    ]);
    expect(ledger.counts.get(DAY)).toBe(3);
    expect(everyEntry(ledger)[1]).toEqual({
      kind: "idea_realized",
      occurredOn: DAY,
      sortInstant: `${DAY}T12:00:00.000Z`,
      ideaId: lifeId("5", 1),
      title: "Export CSV",
      project: { id: MUNI, name: "Muni" },
    });
  });

  it("shows only the idea on a day nobody recorded, and keeps the day of code", async () => {
    const ledger = await load({ projects: [muni], items: [ofMuni(1, "Export CSV")] });
    expect(lines(ledger)).toEqual([["idea_realized", "Export CSV"]]);
    expect(ledger.counts.get(DAY)).toBe(1);
    // « 1 jour de code, 1 idée réalisée » is counted on the raw lines (D4).
    expect(ledger.domainEvents).toMatchObject([
      { domainId: "code", occurredOn: DAY, codeIdeasRealized: 1 },
    ]);
    expect(ledger.freeIdeas).toEqual([]);
  });

  it("makes the ideas of a deleted project free again", async () => {
    const ledger = await load({
      projects: [{ ...muni, deletedAt: DELETED_AT }],
      progress: [await recordedDay()],
      items: [ofMuni(1, "Export CSV")],
    });
    expect(everyEntry(ledger)).toMatchObject([
      { kind: "idea_realized", title: "Export CSV", project: null },
    ]);
    expect(ledger.freeIdeas).toHaveLength(1);
  });
});

describe("up to today", () => {
  it("shows nothing dated after it, whatever the source", async () => {
    const tomorrow = { status: stampAt(`${LIFE_TOMORROW}T10:00:00.000Z`) };
    const ledger = await load({
      souvenirs: [buildSouvenir({ occurredOn: LIFE_TOMORROW })],
      achievements: [buildAchievement({ earnedOn: LIFE_TOMORROW })],
      items: [
        item(1, "movie", "Demain", { status: "watched", watchedAt: LIFE_TOMORROW }),
        idea(1, "Réalisée demain", { realizedOn: LIFE_TOMORROW, fieldsUpdatedAt: tomorrow }),
      ],
      compositionSessions: [
        {
          id: lifeId("8", 1),
          compositionId: lifeId("7", 1),
          compositionTitle: "Nuit claire",
          date: LIFE_TOMORROW,
          startedAt: null,
          durationMinutes: 30,
          stage: null,
        },
      ],
    });
    expect(ledger.days).toEqual([]);
    expect([ledger.souvenirs, ledger.achievements, ledger.domainEvents]).toEqual([[], [], []]);
    expect(ledger.compositionSessions).toEqual([]);
    // Noted before today all the same.
    expect(ledger.freeIdeas).toMatchObject([{ notedOn: "2026-11-01", realizedOn: null }]);
  });
});

describe("the seeded year", () => {
  it("orders the days, newest first, with a key per line that a new load keeps", async () => {
    const ledger = ledgerOf(await createLife(await seededYear()));
    const [first, second] = [await ledger.load(), await ledger.load()];
    const days = first.days.map((day) => day.date);
    expect(days).toEqual([...new Set(days)].sort().reverse());
    expect(days[0]).toBe(LIFE_TODAY);

    const keys = everyEntry(first).map(timelineEntryKey);
    expect(keys.length).toBeGreaterThan(400);
    expect(new Set(keys).size).toBe(keys.length);
    expect(everyEntry(second).map(timelineEntryKey)).toEqual(keys);
  });

  it("reaches the same goals as when they read everything themselves", async () => {
    const life = await createLife(await seededYear());
    const { goals } = await ledgerOf(life).load();
    expect(goals).toHaveLength(8);
    expect(goals).toEqual(await life.goalUseCases.listCompleted(ALL_TIME));
  });

  it("reads each list once", async () => {
    const life = await createLife(await seededYear());
    await ledgerOf(life).load();
    expect(life.reads.all()).toEqual({
      achievements: 1,
      checkins: 1,
      goals: 1,
      "items:book": 1,
      "items:idea": 1,
      "items:movie": 1,
      "items:music_track": 1,
      "items:recipe": 1,
      "music.compositions": 1,
      "music.djSets": 1,
      "music.logs": 1,
      "music.sessions": 1,
      "plants.care": 1,
      "plants.milestones": 1,
      progress: 1,
      // The days of code, then which projects are live: a small table.
      projects: 2,
      readingDays: 1,
      souvenirs: 1,
      workouts: 1,
    });
  });

  it("reads everything again at the next load", async () => {
    const life = await createLife(await seededYear());
    const ledger = ledgerOf(life);
    const before = (await ledger.load()).counts.get(DAY) ?? 0;
    await life.souvenirs.upsert(buildSouvenir({ id: lifeId("d", 900), occurredOn: DAY }));
    expect((await ledger.load()).counts.get(DAY)).toBe(before + 1);
  });
});

describe("a source that fails (D5)", () => {
  const broken = () => Promise.reject(new Error("unreadable"));
  type Break = (life: Life) => Partial<LifeLedgerDeps>;
  const port =
    <K extends "fitnessWorkouts" | "musicPractice" | "plants" | "codeProjects">(
      name: K,
      methods: object,
    ): Break =>
    (life) => ({
      recap: (items) => {
        const ports = life.recap(items);
        return { ...ports, [name]: { ...ports[name], ...methods } };
      },
    });
  const itemsOf =
    (type: string): Break =>
    (life) => ({
      items: { query: (query) => (query?.type === type ? broken() : life.items.query(query)) },
    });
  /** What a line belongs to: its kind, or its domain. */
  const sourceOf = (entry: TimelineEntry) =>
    entry.kind === "domain"
      ? entry.achievement.domainId
      : entry.kind === "idea_realized"
        ? entry.project === null
          ? "free idea"
          : "project idea"
        : entry.kind;

  const cases: [string, Break, string[]][] = [
    ["the books", itemsOf("book"), ["book", "reading"]],
    ["the films", itemsOf("movie"), ["movie"]],
    ["the ideas", itemsOf("idea"), ["code", "free idea", "project idea"]],
    ["the workouts", port("fitnessWorkouts", { list: broken }), ["fitness"]],
    ["the music", port("musicPractice", { listCompositions: broken }), ["music_track"]],
    ["the plants", port("plants", { listCareEventsInRange: broken }), ["plants"]],
    [
      "the days of code",
      port("codeProjects", { listProgressInRange: broken }),
      ["code", "project idea"],
    ],
    ["the souvenirs", () => ({ souvenirs: { list: broken, subscribe: vi.fn() } }), ["souvenir"]],
    [
      "the réalisations",
      () => ({ achievements: { list: broken, subscribe: vi.fn() } }),
      ["achievement"],
    ],
    ["the goals", () => ({ completedGoals: broken }), ["goal_completed"]],
    [
      "the reading days",
      () => ({ readingDays: () => ({ list: broken, subscribe: vi.fn() }) }),
      ["reading"],
    ],
  ];

  it.each(cases)("leaves the others when it is %s", async (_, breakSource, gone) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const life = await createLife(await seededYear());
    const everySource = await ledgerOf(life).load();
    const whole = everyEntry(everySource);
    expect(everySource.complete).toBe(true);
    expect(logged).not.toHaveBeenCalled();
    expect(whole.map(sourceOf)).toEqual(expect.arrayContaining(gone));

    const ledger = await ledgerOf(life, breakSource(life)).load();
    expect(ledger.complete).toBe(false);
    // Goals are counted on the other sources: theirs may be missing too, never on a wrong day.
    const goals = whole.filter((entry) => entry.kind === "goal_completed").map(timelineEntryKey);
    const left = everyEntry(ledger);
    expect(left.filter((e) => e.kind !== "goal_completed").map(timelineEntryKey)).toEqual(
      whole
        .filter((e) => e.kind !== "goal_completed" && !gone.includes(sourceOf(e)))
        .map(timelineEntryKey),
    );
    for (const entry of left.filter((e) => e.kind === "goal_completed")) {
      expect(goals).toContain(timelineEntryKey(entry));
      expect(whole).toContainEqual(entry);
    }
    expect(logged).toHaveBeenCalled();
  });

  it("tells an account it cannot read from a new one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const life = await createLife(emptyLife());
    expect(await ledgerOf(life).load()).toMatchObject({ days: [], complete: true });
    const unreadable = ledgerOf(life, {
      items: { query: broken },
      souvenirs: { list: broken, subscribe: vi.fn() },
      achievements: { list: broken, subscribe: vi.fn() },
    });
    expect(await unreadable.load()).toMatchObject({ days: [], complete: false });
  });

  it("keeps only the ideas without a project when the projects cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const life = await createLife({
      ...emptyLife(),
      projects: [muni],
      items: [idea(1, "Libre"), idea(2, "De Muni", { projectId: MUNI })],
    });
    vi.spyOn(life.projects, "list").mockImplementation(broken);
    expect(lines(await ledgerOf(life).load())).toEqual([["idea_realized", "Libre"]]);
  });
});

describe("a day's number is its counted lines (FR-007, SC-001)", () => {
  /** The same number, from the rows and the récap's own events, without the ledger. */
  async function expectedCounts(life: Life): Promise<Map<string, number>> {
    const { rows } = life;
    const live = new Set(rows.projects.filter((p) => p.deletedAt === null).map((p) => p.id));
    const books = new Map(rows.items.filter((i) => i.type === "book").map((i) => [i.id, i]));
    const events = await createDomainEventsQuery(life.recap()).list({
      ...ALL_TIME,
      timeZone: LIFE_ZONE,
    });
    const finished = new Set(
      events.filter((e) => e.domainId === "book").map((e) => `${e.sourceItemId} ${e.occurredOn}`),
    );
    const days = [
      ...events.filter((event) => event.domainId !== "code").map((event) => event.occurredOn),
      ...rows.progress
        .filter((row) => row.deletedAt === null && live.has(row.projectId))
        .map((row) => row.progressOn),
      ...rows.items
        .filter((i) => i.type === "idea" && i.deletedAt === null && i.status === "realized")
        .map((i) => i.realizedOn!),
      ...rows.souvenirs.filter((row) => row.deletedAt === null).map((row) => row.occurredOn),
      ...rows.readingDays
        .filter((row) => row.deletedAt === null && !row.insightsOnly)
        .filter((row) => books.get(row.bookId)?.deletedAt === null)
        .filter((row) => !finished.has(`${row.bookId} ${row.readOn}`))
        .map((row) => row.readOn),
    ].filter((day) => day <= LIFE_TODAY);
    const counts = new Map<string, number>();
    for (const day of days) counts.set(day, (counts.get(day) ?? 0) + 1);
    return counts;
  }

  it("on 150 random histories", async () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const life = await createLife(await randomLife(seed));
      const ledger = await ledgerOf(life).load();
      const counted = ledger.days
        .map((day) => [day.date, day.entries.filter(isCountedEntry).length] as const)
        .filter(([, count]) => count > 0);
      expect([...ledger.counts], `seed ${seed}`).toEqual(counted);
      expect(new Map(counted), `seed ${seed}`).toEqual(await expectedCounts(life));
      expect(ledger.days.every((day) => day.date <= LIFE_TODAY)).toBe(true);
      const keys = everyEntry(ledger).map(timelineEntryKey);
      expect(new Set(keys).size, `seed ${seed}`).toBe(keys.length);
    }
  });
});

describe("five years of history (SC-003)", () => {
  it("loads well under a second: the phone is slower, so the budget is a quarter of it", async () => {
    const ledger = ledgerOf(await createLife(fiveYears()));
    // Warm-up (first-call JIT), then the measured load.
    await ledger.load();
    const started = performance.now();
    const { days, counts } = await ledger.load();
    const elapsed = performance.now() - started;
    expect(days.length).toBeGreaterThan(1400);
    expect(counts.get(dayBefore(0))).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(250);
  });
});

describe("subscribe", () => {
  it("relays every source until it is stopped", async () => {
    const life = await createLife(emptyLife());
    const others = new Set<() => void>();
    const listener = vi.fn();
    const stop = ledgerOf(life, {
      subscriptions: [
        (other) => {
          others.add(other);
          return () => others.delete(other);
        },
      ],
    }).subscribe(listener);
    await life.souvenirs.upsert(buildSouvenir());
    await life.achievements.upsert(buildAchievement());
    others.forEach((notify) => notify());
    expect(listener).toHaveBeenCalledTimes(3);

    stop();
    await life.souvenirs.upsert(buildSouvenir());
    expect(others.size).toBe(0);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
