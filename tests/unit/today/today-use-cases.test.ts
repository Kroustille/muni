import { describe, expect, it, vi } from "vitest";

import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { emptyPlantsRecapRepository } from "@/application/ports/plants-recap-repository";
import {
  createTodayUseCases,
  snapshotItemQuery,
  type TodayDeps,
} from "@/application/today/today-use-cases";
import type { BookQuote } from "@/domain/book-quote";
import { updateItem, type Item } from "@/domain/item";
import { InMemoryBookQuoteRepository } from "../../helpers/in-memory-book-quote-repository";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMovieQuoteRepository } from "../../helpers/in-memory-movie-quote-repository";
import { makeItem } from "../../helpers/item-repository.contract";
import { InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import { archivedProject, buildHistory, buildProject } from "../code-projects/fixtures";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { scheduledSession, template, workoutLog } from "../fitness/fixtures";
import { buildReadingDay, memoryReadingDayStore, stampAt } from "../reading-days/fixtures";

/** Wednesday 9 December 2026, 18:30 in Paris. */
const NOW = Date.parse("2026-12-09T17:30:00Z");

async function setup(items: Item[] = [], souvenirs: { deletedAt: string | null }[] = []) {
  const repository = new InMemoryItemRepository();
  for (const item of items) await repository.put(item, { enqueue: false });
  const bookQuotes = new InMemoryBookQuoteRepository();
  const listSouvenirs = vi.fn(async () => souvenirs);
  const query = vi.spyOn(repository, "query");
  const deps: TodayDeps = {
    items: repository,
    recap: {
      fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
      musicPractice: emptyMusicPracticeRecapRepository,
      plants: emptyPlantsRecapRepository,
    },
    bookQuotes,
    movieQuotes: new InMemoryMovieQuoteRepository(),
    souvenirs: { list: listSouvenirs },
    now: () => NOW,
  };
  return { useCases: createTodayUseCases(deps), bookQuotes, listSouvenirs, query, deps };
}

const setupWith = (items: Item[]) => setup(items);

describe("createTodayUseCases().load", () => {
  it("greets a new account and asks for the welcome card, with every block empty", async () => {
    const { useCases } = await setup();
    expect(await useCases.load()).toEqual({
      greeting: { dateKey: "2026-12-09", part: "evening" },
      inProgress: [],
      projects: [],
      week: null,
      quote: null,
      newAccount: true,
      resurfacedIdea: null,
      workout: null,
      compositionFocus: null,
      compositionStall: null,
      compositionStallToday: false,
    });
  });

  it("is not a new account once a souvenir exists, even without items", async () => {
    const { useCases } = await setup([], [{ deletedAt: null }]);
    expect((await useCases.load()).newAccount).toBe(false);
  });

  it("still counts as new when the only souvenir was deleted", async () => {
    const { useCases } = await setup([], [{ deletedAt: "2026-12-01T10:00:00.000Z" }]);
    expect((await useCases.load()).newAccount).toBe(true);
  });

  it("fills En cours, Ta semaine and the quote from a single read of the items", async () => {
    const reading = makeItem({
      type: "book",
      title: "Veiller sur elle",
      status: "reading",
      pagesRead: 212,
      pageCount: 580,
    });
    const watched = makeItem({ type: "movie", status: "watched", watchedAt: "2026-12-08" });
    const finished = updateItem(makeItem({ type: "book", status: "read" }), {
      fieldsUpdatedAt: { status: "2026-12-07T09:00:00.000Z" },
    });
    const { useCases, bookQuotes, listSouvenirs, query } = await setup([
      reading,
      watched,
      finished,
    ]);
    const saved: BookQuote = {
      id: "00000000-0000-4000-8000-0000000000c1",
      bookItemId: reading.id,
      text: "Une phrase qui reste.",
      page: 12,
      createdAt: "2026-12-01T10:00:00.000Z",
      deletedAt: null,
      fieldsUpdatedAt: {},
    };
    await bookQuotes.upsert(saved);

    const snapshot = await useCases.load();

    expect(snapshot.newAccount).toBe(false);
    expect(snapshot.inProgress.map((card) => card.item.title)).toEqual(["Veiller sur elle"]);
    expect(snapshot.week).toEqual({
      activities: [
        { kind: "movie", count: 1 },
        { kind: "book", count: 1 },
      ],
      total: 2,
      closing: false,
    });
    expect(snapshot.quote).toMatchObject({
      text: "Une phrase qui reste.",
      itemTitle: "Veiller sur elle",
      page: 12,
    });
    // SC-010: one items read for every block; souvenirs are not read when items exist.
    expect(query).toHaveBeenCalledTimes(1);
    expect(listSouvenirs).not.toHaveBeenCalled();
  });
});

describe("createTodayUseCases().load: the resurfaced idea (021 US3)", () => {
  it("hands every row, deleted ones included, to the rule and keeps them out of the other blocks", async () => {
    const reading = makeItem({ type: "book", title: "Veiller sur elle", status: "reading" });
    const gone = updateItem(makeItem({ type: "book", title: "Supprimé", status: "reading" }), {
      deletedAt: "2026-12-01T10:00:00.000Z",
    });
    const idea = makeItem({
      type: "idea",
      title: "Randonnée du lac",
      notes: "Randonnée du lac",
      status: "open",
    });
    const { deps, query } = await setupWith([reading, gone, idea]);
    const resurface = vi.fn(async () => ({
      item: idea,
      ageDays: 30,
      notedOn: "2026-11-09",
      today: "2026-12-09",
    }));
    const useCases = createTodayUseCases({ ...deps, resurfacing: { resurface } });

    const snapshot = await useCases.load();

    expect(resurface).toHaveBeenCalledTimes(1);
    const [rows, today] = resurface.mock.calls[0] as unknown as [Item[], string];
    expect(today).toBe("2026-12-09");
    expect(rows.map((row) => row.title).sort()).toEqual(
      ["Randonnée du lac", "Supprimé", "Veiller sur elle"].sort(),
    );
    expect(snapshot.resurfacedIdea).toMatchObject({ ageDays: 30, notedOn: "2026-11-09" });
    expect(snapshot.inProgress.map((card) => card.item.title)).toEqual(["Veiller sur elle"]);
    // SC-010 / FR-043: still one read of the items.
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("is null without the resurfacing dependency or when the rule shows nothing", async () => {
    const { deps } = await setupWith([]);
    expect((await createTodayUseCases(deps).load()).resurfacedIdea).toBeNull();
    const none = createTodayUseCases({ ...deps, resurfacing: { resurface: async () => null } });
    expect((await none.load()).resurfacedIdea).toBeNull();
  });

  it("keeps the other blocks when the claim fails", async () => {
    const { deps } = await setupWith([]);
    const failing = createTodayUseCases({
      ...deps,
      resurfacing: {
        resurface: async () => {
          throw new Error("disk full");
        },
      },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await failing.load()).resurfacedIdea).toBeNull();
    error.mockRestore();
  });
});

describe("snapshotItemQuery", () => {
  it("filters like the repository query: type, status and deleted rows", async () => {
    const book = makeItem({ type: "book", status: "read" });
    const toRead = makeItem({ type: "book", status: "to_read" });
    const film = makeItem({ type: "movie" });
    const gone = updateItem(makeItem({ type: "book" }), { deletedAt: "2026-12-01T10:00:00.000Z" });
    const snapshot = snapshotItemQuery([book, toRead, film, gone]);

    expect(await snapshot.query()).toEqual([book, toRead, film]);
    expect(await snapshot.query({ type: "book" })).toEqual([book, toRead]);
    expect(await snapshot.query({ type: "book", status: "read" })).toEqual([book]);
    expect(await snapshot.query({ type: "book", includeDeleted: true })).toEqual([
      book,
      toRead,
      gone,
    ]);
  });
});

describe("createTodayUseCases().load: Projets (020 FR-024)", () => {
  const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

  async function withCodeProjects(projects: CodeProject[], progress: CodeProgress[]) {
    const listSouvenirs = vi.fn(async () => []);
    const deps: TodayDeps = {
      items: new InMemoryItemRepository(),
      recap: {
        fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
        musicPractice: emptyMusicPracticeRecapRepository,
        plants: emptyPlantsRecapRepository,
      },
      bookQuotes: new InMemoryBookQuoteRepository(),
      movieQuotes: new InMemoryMovieQuoteRepository(),
      souvenirs: { list: listSouvenirs },
      codeProjects: {
        listProjects: async () => projects,
        listProgress: async () => progress,
      },
      now: () => NOW,
    };
    return createTodayUseCases(deps).load();
  }

  it("lists the recent live projects, newest first, and a project alone is not a new account", async () => {
    const projects = [
      buildProject({ id: ID(1), name: "Carnet" }),
      buildProject({ id: ID(2), name: "Muni" }),
      archivedProject({ id: ID(3), name: "Ancien" }),
    ];
    const progress = [
      ...(await buildHistory(ID(1), ["2026-12-01"])),
      ...(await buildHistory(ID(2), ["2026-12-08"])),
      ...(await buildHistory(ID(3), ["2026-12-09"])),
    ];
    const snapshot = await withCodeProjects(projects, progress);
    expect(snapshot.projects.map((row) => row.project.name)).toEqual(["Muni", "Carnet"]);
    expect(snapshot.newAccount).toBe(false);
  });

  it("carries each listed project's next idea (024 FR-019), and none without open ideas", async () => {
    const projects = [
      buildProject({ id: ID(1), name: "Carnet" }),
      buildProject({ id: ID(2), name: "Muni" }),
    ];
    const progress = [
      ...(await buildHistory(ID(1), ["2026-12-01"])),
      ...(await buildHistory(ID(2), ["2026-12-08"])),
    ];
    const idea = (title: string, projectRank: string, status: "open" | "realized" = "open") =>
      makeItem({ type: "idea", title, notes: title, status, projectId: ID(2), projectRank });
    const items = new InMemoryItemRepository();
    for (const item of [
      idea("Mode sombre", "a1"),
      idea("Export CSV", "a0"),
      idea("Recherche", "Zz", "realized"),
    ]) {
      await items.put(item, { enqueue: false });
    }
    const snapshot = await createTodayUseCases({
      items,
      recap: {
        fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
        musicPractice: emptyMusicPracticeRecapRepository,
        plants: emptyPlantsRecapRepository,
      },
      bookQuotes: new InMemoryBookQuoteRepository(),
      movieQuotes: new InMemoryMovieQuoteRepository(),
      souvenirs: { list: async () => [] },
      codeProjects: { listProjects: async () => projects, listProgress: async () => progress },
      now: () => NOW,
    }).load();
    const [muni, carnet] = snapshot.projects;
    expect(muni?.project.name).toBe("Muni");
    expect(muni?.ideas?.openCount).toBe(2);
    expect(muni?.ideas?.next?.title).toBe("Export CSV");
    expect(carnet?.ideas).toBeUndefined();
  });

  it("has no projects for an account without any", async () => {
    const snapshot = await withCodeProjects([], []);
    expect(snapshot.projects).toEqual([]);
    expect(snapshot.newAccount).toBe(true);
  });
});

describe("createTodayUseCases().load: the workout tile (019 FR-064)", () => {
  const TODAY = "2026-12-09";

  async function withFitness(options: {
    items?: Item[];
    workouts?: FitnessWorkoutLog[];
    planned?: FitnessScheduledSession[];
    templates?: FitnessSessionTemplate[];
    skips?: FitnessSkipRecord[];
  }) {
    const { deps } = await setup(options.items ?? []);
    const workouts = new InMemoryFitnessWorkoutRepository();
    workouts.seed(options.workouts ?? []);
    const listWorkouts = vi.spyOn(workouts, "list");
    const plannedOn = vi.fn(async (date: string) =>
      (options.planned ?? []).filter((row) => row.calendarDate === date),
    );
    const templateById = vi.fn(async (id: string) =>
      (options.templates ?? []).find((row) => row.id === id),
    );
    const skips = vi.fn(async () => options.skips ?? []);
    deps.recap.fitnessWorkouts = workouts;
    deps.fitness = { plannedOn, template: templateById, skips };
    return {
      load: () => createTodayUseCases(deps).load(),
      listWorkouts,
      plannedOn,
      templateById,
      skips,
    };
  }

  it("has no tile without the fitness source", async () => {
    const { useCases } = await setup();
    expect((await useCases.load()).workout).toBeNull();
  });

  it("shows the workout in progress from the one workouts read « Ta semaine » uses too", async () => {
    const live = workoutLog({
      title: "Haut du corps",
      calendarDate: TODAY,
      status: "in_progress",
      completedAt: null,
    });
    const done = workoutLog({ calendarDate: "2026-12-08" });
    const { load, listWorkouts, templateById, skips } = await withFitness({
      workouts: [live, done],
    });
    const snapshot = await load();
    expect(snapshot.workout).toEqual({
      kind: "workout",
      status: "live",
      workoutId: live.id,
      title: "Haut du corps",
    });
    expect(snapshot.week?.activities).toEqual([{ kind: "workout", count: 1 }]);
    // SC-010: one read of the workouts for both blocks; nothing more when one is in progress.
    expect(listWorkouts).toHaveBeenCalledTimes(1);
    expect(templateById).not.toHaveBeenCalled();
    expect(skips).not.toHaveBeenCalled();
  });

  it("shows a séance planned today, and reads its séance only then", async () => {
    const upper = template({ title: "Haut du corps" });
    const planned = scheduledSession({ calendarDate: TODAY, sessionTemplateId: upper.id });
    const { load, plannedOn, templateById } = await withFitness({
      planned: [planned, scheduledSession({ calendarDate: "2026-12-10" })],
      templates: [upper],
    });
    expect((await load()).workout).toEqual({
      kind: "workout",
      status: "planned",
      title: "Haut du corps",
      template: upper,
      scheduled: planned,
    });
    expect(plannedOn).toHaveBeenCalledWith(TODAY);
    expect(templateById).toHaveBeenCalledTimes(1);

    const nothing = await withFitness({});
    expect((await nothing.load()).workout).toBeNull();
    expect(nothing.templateById).not.toHaveBeenCalled();
    expect(nothing.skips).not.toHaveBeenCalled();
  });

  it("keeps En cours at four cards: the workout and three books", async () => {
    const books = [1, 2, 3, 4].map((n) =>
      makeItem({ type: "book", status: "reading", title: `Livre ${n}` }),
    );
    const live = workoutLog({ status: "in_progress", completedAt: null, calendarDate: TODAY });
    const withWorkout = await withFitness({ items: books, workouts: [live] });
    expect((await withWorkout.load()).inProgress).toHaveLength(3);
    const without = await withFitness({ items: books });
    expect((await without.load()).inProgress).toHaveLength(4);
  });

  it("keeps every other block when the fitness read fails", async () => {
    const { deps } = await setup([makeItem({ type: "book", status: "reading" })]);
    deps.fitness = {
      plannedOn: async () => {
        throw new Error("IndexedDB closed");
      },
      template: async () => undefined,
      skips: async () => [],
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const snapshot = await createTodayUseCases(deps).load();
    expect(snapshot.workout).toBeNull();
    expect(snapshot.inProgress).toHaveLength(1);
    error.mockRestore();
  });
});

describe("createTodayUseCases().load: reading days (026)", () => {
  const TODAY = "2026-12-09";
  const reading = (title: string, day: string) =>
    updateItem(makeItem({ type: "book", status: "reading", title }), {
      fieldsUpdatedAt: { status: `${day}T10:00:00.000Z` },
    });

  it("marks the tiles, orders them by touch and counts the week, from two small reads", async () => {
    const rose = reading("Le Nom de la rose", "2026-12-01");
    const dune = reading("Dune", "2026-12-05");
    const { deps, query } = await setup([
      rose,
      dune,
      makeItem({ type: "book", status: "to_read" }),
      makeItem({ type: "movie", status: "in_progress", mediaKind: "series" }),
    ]);
    const days = memoryReadingDayStore([
      await buildReadingDay({
        bookId: rose.id,
        readOn: TODAY,
        page: 212,
        fieldsUpdatedAt: { deletedAt: stampAt("2026-12-09T17:00:00.000Z") },
      }),
      await buildReadingDay({ bookId: rose.id, readOn: "2026-12-07" }),
      await buildReadingDay({ bookId: rose.id, readOn: "2026-12-06" }), // last Sunday
    ]);
    const list = vi.spyOn(days, "list");
    const listByBook = vi.spyOn(days, "listByBook");

    const snapshot = await createTodayUseCases({ ...deps, readingDays: days }).load();

    expect(snapshot.inProgress[0]).toMatchObject({
      item: { title: "Le Nom de la rose" },
      readToday: true,
      todayPage: 212,
    });
    expect(snapshot.inProgress.find((card) => card.item.id === dune.id)).toMatchObject({
      readToday: false,
      todayPage: null,
    });
    expect(snapshot.week?.activities).toEqual([{ kind: "readingDay", count: 2 }]);
    // SC-006: the week and the books « En cours » only, never the whole store; one items read.
    expect(list.mock.calls).toEqual([
      [expect.objectContaining({ startDate: "2026-12-07", endDate: "2026-12-13" })],
    ]);
    expect(listByBook.mock.calls.map(([id]) => id).sort()).toEqual([rose.id, dune.id].sort());
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("keeps every block when the reading days cannot be read", async () => {
    const { deps } = await setup([
      reading("Dune", "2026-12-05"),
      makeItem({ type: "movie", status: "watched", watchedAt: "2026-12-08" }),
    ]);
    const failing = async () => {
      throw new Error("IndexedDB closed");
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const snapshot = await createTodayUseCases({
      ...deps,
      readingDays: { list: failing, listByBook: failing },
    }).load();
    expect(snapshot).toEqual(await createTodayUseCases(deps).load());
    expect(snapshot.inProgress).toHaveLength(1);
    expect(snapshot.week?.activities).toEqual([{ kind: "movie", count: 1 }]);
    error.mockRestore();
  });
});
