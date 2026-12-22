import { createCodeProjectsRecapQuery } from "@/application/code-projects/code-recap-query";
import {
  createGoalUseCases,
  type GoalUseCases,
} from "@/application/memories-growth/goal-use-cases";
import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import type { AnnualGoalRow } from "@/application/memories-growth/virtual-goals";
import type { ItemQuery, ItemRepository } from "@/application/ports/item-repository";
import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import type {
  PlantCareEventRecapRow,
  VegetableMilestoneRecapRow,
} from "@/application/ports/plants-recap-repository";
import type { ReadingDayStore } from "@/application/ports/reading-days-repositories";
import {
  createReadingDaysQuery,
  type ReadingDaysQuery,
} from "@/application/reading-days/reading-days-query";
import type { RecapDeps } from "@/application/recap/contributor-types";
import type { Achievement } from "@/domain/achievement";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Goal, GoalCheckin } from "@/domain/goal";
import { newItem, updateItem, type Item, type ItemPatch, type ItemType } from "@/domain/item";
import type {
  CompositionSessionRecapRow,
  DjSetRecapRow,
  MusicCompositionRecapRow,
  PracticeLogRecapRow,
} from "@/domain/music-practice/recap-types";
import type { ReadingDay } from "@/domain/reading-day";
import type { Souvenir } from "@/domain/souvenir";
import { updateStoredRow } from "../../helpers/memory-synced-store";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { buildProgress, buildProject, daysBack } from "../code-projects/fixtures";
import { workoutLog } from "../fitness/fixtures";
import {
  buildReadingDay,
  memoryReadingDayStore,
  seededRandom,
  stampAt,
} from "../reading-days/fixtures";
import { InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";
import { buildAchievement, buildGoal, buildGoalCheckin, buildSouvenir } from "./fixtures";

/**
 * Fixtures of 027 (T2702): whole lives, as plain rows, and the in-memory stores that serve them
 * and count their reads. `figures-unchanged.test.ts` holds literals taken from `seededYear`:
 * never change its rows, add new ones to a test instead.
 */

/** 2026-12-09 (a Wednesday) at noon in Paris. */
export const LIFE_NOW = Date.UTC(2026, 11, 9, 11, 0, 0);
export const LIFE_TODAY = "2026-12-09";
export const LIFE_TOMORROW = "2026-12-10";
export const LIFE_ZONE = "Europe/Paris";
export const lifeClock = (): number => LIFE_NOW;

/** `days` days before `LIFE_TODAY` (negative: after it), as `YYYY-MM-DD`. */
export function dayBefore(days: number): string {
  return new Date(LIFE_NOW - days * 86_400_000).toISOString().slice(0, 10);
}

const DELETED_AT = "2026-12-01T10:00:00.000Z";

/** Everything a device holds that 027 reads, deleted rows included. */
export type LifeRows = {
  items: Item[];
  workouts: FitnessWorkoutLog[];
  compositions: MusicCompositionRecapRow[];
  compositionSessions: CompositionSessionRecapRow[];
  djSets: DjSetRecapRow[];
  practiceLogs: PracticeLogRecapRow[];
  careEvents: PlantCareEventRecapRow[];
  milestones: VegetableMilestoneRecapRow[];
  projects: CodeProject[];
  progress: CodeProgress[];
  souvenirs: Souvenir[];
  achievements: Achievement[];
  goals: Goal[];
  checkins: GoalCheckin[];
  readingDays: ReadingDay[];
  /** The year goals of 002 and 003. */
  readingGoals: AnnualGoalRow[];
  watchGoals: AnnualGoalRow[];
};

export function emptyLife(): LifeRows {
  return {
    items: [],
    workouts: [],
    compositions: [],
    compositionSessions: [],
    djSets: [],
    practiceLogs: [],
    careEvents: [],
    milestones: [],
    projects: [],
    progress: [],
    souvenirs: [],
    achievements: [],
    goals: [],
    checkins: [],
    readingDays: [],
    readingGoals: [],
    watchGoals: [],
  };
}

// ---------------------------------------------------------------------------------------------
// Stores that count their reads
// ---------------------------------------------------------------------------------------------

/** How many times each list was read, by name; `clear()` starts a new count. */
export class ReadCounter {
  private readonly counts = new Map<string, number>();

  add(name: string): void {
    this.counts.set(name, (this.counts.get(name) ?? 0) + 1);
  }

  of(name: string): number {
    return this.counts.get(name) ?? 0;
  }

  /** Every list read since the last `clear()`, sorted by name. */
  all(): Record<string, number> {
    return Object.fromEntries([...this.counts].sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  clear(): void {
    this.counts.clear();
  }
}

/** One synced local store in memory; `upsert` tells the listeners, as IndexedDB does. */
export class CountingStore<
  T extends { id: string; deletedAt: string | null },
> implements SyncedLocalStore<T> {
  readonly rows: Map<string, T>;
  readonly listeners = new Set<() => void>();

  constructor(
    initial: readonly T[] = [],
    private readonly name = "store",
    private readonly reads = new ReadCounter(),
  ) {
    this.rows = new Map(initial.map((row) => [row.id, row]));
  }

  async get(id: string) {
    return this.rows.get(id);
  }

  async list(includeDeleted = false) {
    this.reads.add(this.name);
    return [...this.rows.values()].filter((row) => includeDeleted || row.deletedAt === null);
  }

  async upsert(row: T) {
    this.rows.set(row.id, row);
    for (const listener of [...this.listeners]) listener();
    return row;
  }

  async update(id: string, change: (current: T) => T | null) {
    return updateStoredRow(this.rows, id, change, () =>
      this.listeners.forEach((listener) => listener()),
    );
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async outbox() {
    return [];
  }

  async clearOutbox() {}
}

/** Queries count as `items:book`, `items:movie`…, and `items:*` without a type. */
class CountingItems extends InMemoryItemRepository {
  constructor(private readonly reads: ReadCounter) {
    super();
  }

  override async query(query: ItemQuery = {}) {
    this.reads.add(`items:${query.type ?? "*"}`);
    return super.query(query);
  }
}

class CountingWorkouts extends InMemoryFitnessWorkoutRepository {
  constructor(private readonly reads: ReadCounter) {
    super();
  }

  override async list() {
    this.reads.add("workouts");
    return super.list();
  }
}

/** One device: its rows behind the ports and queries the app wires over IndexedDB. */
export type Life = {
  rows: LifeRows;
  /**
   * `items:<type>`, `workouts`, `music.compositions`, `music.sessions`, `music.djSets`,
   * `music.logs`, `plants.care`, `plants.milestones`, `projects`, `progress`, `souvenirs`,
   * `achievements`, `goals`, `checkins`, `readingDays`.
   */
  reads: ReadCounter;
  items: InMemoryItemRepository;
  /** The récap ports over `items` (this life's own by default), days of code included. */
  recap: (items?: Pick<ItemRepository, "query">) => RecapDeps;
  souvenirs: CountingStore<Souvenir>;
  achievements: CountingStore<Achievement>;
  projects: CountingStore<CodeProject>;
  progress: CountingStore<CodeProgress>;
  readingDayStore: Pick<ReadingDayStore, "list" | "subscribe">;
  /** 026's query over this life's items: each `list` reads `items:book` and `readingDays`. */
  readingDays: ReadingDaysQuery;
  /** Objectifs over the same sources, year goals of 002 and 003 included. */
  goalUseCases: GoalUseCases;
  now: () => number;
};

export async function createLife(rows: LifeRows): Promise<Life> {
  const reads = new ReadCounter();
  const counted =
    <T>(name: string, list: () => T) =>
    async (): Promise<T> => {
      reads.add(name);
      return list();
    };
  const within = <T extends { occurredAt: string }>(list: readonly T[], from: string, to: string) =>
    list.filter((row) => row.occurredAt >= from && row.occurredAt <= to);

  const items = new CountingItems(reads);
  for (const item of rows.items) await items.put(item, { enqueue: false });
  const fitnessWorkouts = new CountingWorkouts(reads);
  fitnessWorkouts.seed(rows.workouts);
  const projects = new CountingStore(rows.projects, "projects", reads);
  const progress = new CountingStore(rows.progress, "progress", reads);
  const souvenirs = new CountingStore(rows.souvenirs, "souvenirs", reads);
  const readingRows = memoryReadingDayStore(rows.readingDays);
  const readingDayStore: Life["readingDayStore"] = {
    list: (...args) => {
      reads.add("readingDays");
      return readingRows.list(...args);
    },
    subscribe: readingRows.subscribe,
  };

  const recap: Life["recap"] = (over = items) => ({
    items: over,
    fitnessWorkouts,
    musicPractice: {
      listCompositions: counted("music.compositions", () => rows.compositions),
      listCompositionSessions: counted("music.sessions", () => rows.compositionSessions),
      listDjSets: counted("music.djSets", () => rows.djSets),
      listPracticeLogs: counted("music.logs", () => rows.practiceLogs),
    },
    plants: {
      listCareEventsInRange: (from, to) =>
        counted("plants.care", () => within(rows.careEvents, from, to))(),
      listMilestonesInRange: (from, to) =>
        counted("plants.milestones", () => within(rows.milestones, from, to))(),
    },
    codeProjects: createCodeProjectsRecapQuery({ projects, progress, items: over }),
  });

  const meta = new Map<string, unknown>();
  const goalUseCases = createGoalUseCases({
    goals: new CountingStore(rows.goals, "goals", reads),
    checkins: new CountingStore(rows.checkins, "checkins", reads),
    souvenirs,
    domainEvents: createDomainEventsQuery(recap()),
    annualGoals: {
      listReadingGoals: async () => rows.readingGoals,
      listWatchGoals: async () => rows.watchGoals,
    },
    meta: {
      get: async (key) => meta.get(key) as never,
      set: async (key, value) => void meta.set(key, value),
    },
    idGenerator: { newId: () => lifeId("9", 1) },
    now: lifeClock,
  });

  return {
    rows,
    reads,
    items,
    recap,
    souvenirs,
    achievements: new CountingStore(rows.achievements, "achievements", reads),
    projects,
    progress,
    readingDayStore,
    readingDays: createReadingDaysQuery({ items, days: readingDayStore }),
    goalUseCases,
    now: lifeClock,
  };
}

// ---------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------

/** A uuid from one hexadecimal digit (the kind of row) and a number: the same at every run. */
export function lifeId(kind: string, n: number): string {
  return `${kind}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

const noon = (day: string): string => `${day}T11:00:00.000Z`;

/** An item with a fixed id; `patch` may hold what `newItem` does not take (stamps, deletion). */
function lifeItem(
  type: ItemType,
  id: string,
  title: string,
  createdOn: string,
  patch: ItemPatch,
): Item {
  const required = { music_track: { artist: "Artiste" }, idea: { notes: title } };
  const extra = type === "music_track" || type === "idea" ? required[type] : {};
  return updateItem(newItem({ id, type, title, createdAt: noon(createdOn), ...extra }), patch);
}

/** Ids of the seeded year that a test may want to name. */
export const LIFE_PROJECT = lifeId("c", 1);
export const LIFE_ARCHIVED_PROJECT = lifeId("c", 2);
export const LIFE_DELETED_PROJECT = lifeId("c", 3);

function yearBooks(): Item[] {
  const finished = daysBack(dayBefore(2), 13, 26).map((day, n) =>
    lifeItem("book", lifeId("1", n + 1), `Livre ${n + 1}`, "2025-11-20", {
      status: "read",
      finishedOn: day,
      fieldsUpdatedAt: { status: stampAt(noon(day)), finishedOn: stampAt(noon(day)) },
    }),
  );
  return [
    ...finished,
    // Finished before « Terminé quand ? »: its stamp, already the 10th in Paris.
    lifeItem("book", lifeId("1", 101), "Livre d'avant", "2026-01-02", {
      status: "read",
      fieldsUpdatedAt: { read: stampAt("2026-03-09T23:30:00.000Z") },
    }),
    lifeItem("book", lifeId("1", 102), "Livre sans date", "2026-01-02", {
      status: "read",
      finishDateUnknown: true,
      fieldsUpdatedAt: { status: stampAt("2026-04-02T10:00:00.000Z") },
    }),
    lifeItem("book", lifeId("1", 103), "Livre supprimé", "2026-01-02", {
      status: "read",
      finishedOn: "2026-05-05",
      deletedAt: DELETED_AT,
    }),
    lifeItem("book", lifeId("1", 104), "Livre en cours", "2026-01-02", { status: "reading" }),
    lifeItem("book", lifeId("1", 105), "Livre à lire", "2026-01-02", {}),
  ];
}

function yearMovies(): Item[] {
  const films = daysBack(dayBefore(1), 28, 12).map((day, n) =>
    lifeItem("movie", lifeId("2", n + 1), `Film ${n + 1}`, "2025-11-20", {
      status: "watched",
      mediaKind: "film",
      watchedAt: day,
      fieldsUpdatedAt: { status: stampAt(noon(day)), watchedAt: stampAt(noon(day)) },
    }),
  );
  const episodes = (days: readonly string[], season: number) =>
    Object.fromEntries(
      days.map((day, n) => [
        `S${season}E${n + 1}`,
        { watchedAt: day, updatedAt: stampAt(noon(day)) },
      ]),
    );
  return [
    ...films,
    lifeItem("movie", lifeId("2", 201), "Série finie", "2026-02-01", {
      status: "watched",
      mediaKind: "series",
      watchedAt: "2026-05-03",
      episodeProgress: episodes(daysBack("2026-05-03", 8, 7), 1),
    }),
    lifeItem("movie", lifeId("2", 202), "Série en cours", "2026-10-01", {
      status: "to_watch",
      mediaKind: "series",
      episodeProgress: episodes(daysBack(dayBefore(0), 9, 3), 2),
    }),
    lifeItem("movie", lifeId("2", 203), "Film d'avant", "2026-01-02", {
      status: "watched",
      mediaKind: "film",
      fieldsUpdatedAt: { watched: stampAt("2026-06-30T22:30:00.000Z") },
    }),
    lifeItem("movie", lifeId("2", 204), "Film sans date", "2026-01-02", {
      status: "watched",
      mediaKind: "film",
      finishDateUnknown: true,
    }),
    lifeItem("movie", lifeId("2", 205), "Film supprimé", "2026-01-02", {
      status: "watched",
      watchedAt: "2026-05-06",
      deletedAt: DELETED_AT,
    }),
    // Written by a device ahead of Paris: « Ta semaine » counts it, nothing up to today does.
    lifeItem("movie", lifeId("2", 206), "Film de demain", "2026-12-09", {
      status: "watched",
      mediaKind: "film",
      watchedAt: LIFE_TOMORROW,
    }),
  ];
}

function yearTracksAndRecipes(): Item[] {
  const tracks = daysBack(dayBefore(4), 17, 21).map((day, n) =>
    lifeItem("music_track", lifeId("3", n + 1), `Morceau ${n + 1}`, "2025-11-20", {
      status: "listened",
      fieldsUpdatedAt: { status: stampAt(noon(day)) },
    }),
  );
  const recipes = Array.from({ length: 12 }, (_, n) =>
    lifeItem("recipe", lifeId("4", n + 1), `Recette ${n + 1}`, "2025-11-20", {
      cookedDates: daysBack(dayBefore(n * 9), 3, 75),
    }),
  );
  return [
    ...tracks,
    lifeItem("music_track", lifeId("3", 101), "Morceau à écouter", "2026-01-02", {}),
    ...recipes,
    lifeItem("recipe", lifeId("4", 101), "Recette jamais faite", "2026-01-02", {}),
    lifeItem("recipe", lifeId("4", 102), "Recette supprimée", "2026-01-02", {
      cookedDates: ["2026-02-02"],
      deletedAt: DELETED_AT,
    }),
  ];
}

/** An idea realised on `day`, as today's clients write it (both fields under one stamp). */
function realizedIdea(n: number, title: string, day: string, patch: ItemPatch = {}): Item {
  const stamp = stampAt(`${day}T08:00:00.000Z`);
  return lifeItem("idea", lifeId("5", n), title, dayBefore(300), {
    status: "realized",
    realizedOn: day,
    fieldsUpdatedAt: { status: stamp, realizedOn: stamp },
    ...patch,
  });
}

function yearIdeas(): Item[] {
  const free = daysBack(dayBefore(6), 11, 27).map((day, n) =>
    // Older clients wrote no `realizedOn`: the status stamp gives the day.
    realizedIdea(n + 1, `Idée libre ${n + 1}`, day, n % 2 === 0 ? {} : { realizedOn: null }),
  );
  const inProject = (n: number, day: string, projectId = LIFE_PROJECT) =>
    realizedIdea(n, `Idée de code ${n}`, day, {
      projectId,
      ...(n === 33 ? { realizedOn: null } : {}),
    });
  return [
    ...free,
    // Days of code held only by an idea, then recorded days with one and two ideas.
    ...["2026-12-08", "2026-10-07", "2026-08-05"].map((day, n) => inProject(n + 21, day)),
    ...["2026-11-26", "2026-11-26", "2026-11-14"].map((day, n) => inProject(n + 31, day)),
    inProject(41, "2026-09-02", LIFE_ARCHIVED_PROJECT),
    // Its project was deleted: a free idea again.
    inProject(42, "2026-11-04", LIFE_DELETED_PROJECT),
    lifeItem("idea", lifeId("5", 51), "Idée rouverte", "2026-02-01", {
      status: "open",
      fieldsUpdatedAt: { status: stampAt("2026-11-20T08:00:00.000Z") },
    }),
    lifeItem("idea", lifeId("5", 52), "Idée archivée", "2026-02-01", { status: "archived" }),
    lifeItem("idea", lifeId("5", 53), "Idée ouverte du projet", "2026-12-07", {
      projectId: LIFE_PROJECT,
      projectRank: "a0",
    }),
    realizedIdea(54, "Idée supprimée", "2026-11-21", { deletedAt: DELETED_AT }),
  ];
}

function yearWorkouts(): FitnessWorkoutLog[] {
  const log = (n: number, day: string, overrides: Partial<FitnessWorkoutLog> = {}) =>
    workoutLog({
      id: lifeId("6", n),
      calendarDate: day,
      title: n % 2 === 0 ? "Bas du corps" : "Haut du corps",
      ...overrides,
    } as Parameters<typeof workoutLog>[0]);
  return [
    ...daysBack(dayBefore(1), 58, 6).map((day, n) => log(n + 1, day)),
    // Ended after midnight in Paris: the next day.
    log(101, "2026-07-13", { completedAt: "2026-07-13T22:20:00.000Z" }),
    log(102, "2026-12-09", { status: "in_progress", completedAt: null }),
    log(103, "2026-07-20", { deletedAt: DELETED_AT }),
  ];
}

type MusicRows = Pick<LifeRows, "compositions" | "compositionSessions" | "djSets" | "practiceLogs">;

function yearMusic(): MusicRows {
  const composition = (n: number, overrides: Partial<MusicCompositionRecapRow> = {}) => ({
    id: lifeId("7", n),
    title: `Composition ${n}`,
    status: "finished" as const,
    finishedAt: null,
    deletedAt: null,
    releasedOn: null,
    ...overrides,
  });
  const stages = ["idea", "arrangement", null, "mixing"] as const;
  return {
    compositions: [
      ...daysBack(dayBefore(20), 5, 60).map((finishedAt, n) => composition(n + 1, { finishedAt })),
      composition(6, { finishedAt: "2026-12-07", releasedOn: "2026-12-08" }),
      composition(7, { status: "in_progress" }),
      composition(8, { finishedAt: "2026-06-01", releasedOn: "2026-06-12" }),
      composition(9, {
        finishedAt: "2026-06-02",
        releasedOn: "2026-06-03",
        deletedAt: DELETED_AT,
      }),
      // Sorti demain.
      composition(10, { status: "in_progress", releasedOn: LIFE_TOMORROW }),
    ],
    compositionSessions: daysBack(dayBefore(0), 30, 12).map((date, n) => ({
      id: lifeId("8", n + 1),
      compositionId: lifeId("7", 7),
      compositionTitle: "Composition 7",
      date,
      startedAt: n % 3 === 0 ? null : `${date}T18:00:00.000Z`,
      durationMinutes: n % 4 === 0 ? null : 30 + n,
      stage: stages[n % stages.length]!,
    })),
    djSets: (["performed", "performed", "planned", "cancelled"] as const).map((status, n) => ({
      id: lifeId("8", 101 + n),
      title: `Set ${n + 1}`,
      status,
      performedAt: status === "planned" ? null : ["2026-06-20", "2026-11-28"][n % 2]!,
      deletedAt: null,
    })),
    practiceLogs: [
      ...daysBack(dayBefore(2), 34, 10).map((practicedAt, n) => ({
        id: lifeId("8", 201 + n),
        practicedAt,
        practiceKind: n % 3 === 0 ? ("improvisation" as const) : ("structured" as const),
        deletedAt: null,
        instrumentName: "Piano",
        exerciseTitles: n % 2 === 0 ? ["Gammes"] : [],
        learningPieceTitle: n % 5 === 0 ? "Clair de lune" : null,
      })),
      {
        id: lifeId("8", 301),
        practicedAt: "2026-03-03",
        practiceKind: "structured",
        deletedAt: DELETED_AT,
      },
    ],
  };
}

function yearPlants(): Pick<LifeRows, "careEvents" | "milestones"> {
  const care = (n: number, occurredAt: string, parentDeleted = false) => ({
    id: lifeId("b", n),
    plantId: lifeId("b", 901),
    occurredAt,
    title: "Monstera",
    subtitleKey: n % 5 === 0 ? "plants.care.repot" : "plants.care.water",
    parentDeleted,
  });
  return {
    careEvents: [
      ...daysBack(dayBefore(3), 40, 8).map((day, n) => care(n + 1, day)),
      care(101, "2026-10-10", true),
    ],
    milestones: ["2026-04-12", "2026-05-20", "2026-08-02"].map((occurredAt, n) => ({
      id: lifeId("b", 201 + n),
      cultureId: lifeId("b", 902),
      occurredAt,
      title: "Tomates",
      subtitleKey: "plants.milestone.harvest",
      parentDeleted: false,
    })),
  };
}

async function yearCode(): Promise<Pick<LifeRows, "projects" | "progress">> {
  const project = (id: string, name: string, createdAt: string, rest: Partial<CodeProject> = {}) =>
    buildProject({ id, name, createdAt, ...rest });
  const recorded = daysBack("2026-12-02", 48, 6).map((progressOn, n) =>
    buildProgress({ projectId: LIFE_PROJECT, progressOn, note: n % 4 === 0 ? "Refonte" : null }),
  );
  return {
    projects: [
      project(LIFE_PROJECT, "Muni", "2026-01-15T10:00:00.000Z"),
      project(LIFE_ARCHIVED_PROJECT, "Vieux site", "2026-01-20T10:00:00.000Z", {
        archivedAt: "2026-11-20T10:00:00.000Z",
      }),
      // The oldest one: noted first, but it no longer counts.
      project(LIFE_DELETED_PROJECT, "Brouillon", "2026-01-05T10:00:00.000Z", {
        deletedAt: DELETED_AT,
      }),
    ],
    progress: await Promise.all([
      ...recorded,
      // The same day as « Muni », and a day with two realised ideas.
      ...["2026-12-02", "2026-11-19", "2026-11-27"].map((progressOn) =>
        buildProgress({ projectId: LIFE_ARCHIVED_PROJECT, progressOn }),
      ),
      ...["2026-12-05", "2026-02-20"].map((progressOn) =>
        buildProgress({ projectId: LIFE_DELETED_PROJECT, progressOn }),
      ),
      buildProgress({
        projectId: LIFE_PROJECT,
        progressOn: "2026-12-06",
        deletedAt: "2026-12-06T21:00:00.000Z",
      }),
    ]),
  };
}

function yearSouvenirs(): Souvenir[] {
  const souvenir = (n: number, occurredOn: string, overrides: Partial<Souvenir> = {}) =>
    buildSouvenir({
      id: lifeId("d", n),
      occurredOn,
      title: `Souvenir ${n}`,
      favourite: n % 4 === 0,
      createdAt: `${occurredOn}T20:00:00.000Z`,
      ...overrides,
    });
  return [
    ...daysBack(dayBefore(0), 22, 16).map((day, n) => souvenir(n + 1, day)),
    // Years ago, noted this year.
    souvenir(101, "2019-07-14", { createdAt: "2026-01-04T10:00:00.000Z" }),
    souvenir(102, "2020-02-29", { createdAt: "2026-02-03T10:00:00.000Z" }),
    souvenir(103, "2026-11-11", { deletedAt: DELETED_AT }),
  ];
}

/** One goal per metric over every kind of period, then the ones counted by hand. */
function yearGoals(): Pick<LifeRows, "goals" | "checkins" | "readingGoals" | "watchGoals"> {
  const goal = (n: number, title: string, overrides: Partial<Goal>) =>
    buildGoal({ id: lifeId("e", n), title, createdAt: "2026-01-01T10:00:00.000Z", ...overrides });
  const year = {
    periodKind: "year",
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  } as const;
  const fourthQuarter = {
    periodKind: "quarter",
    startDate: "2026-10-01",
    endDate: "2026-12-31",
  } as const;
  const november = {
    periodKind: "month",
    startDate: "2026-11-01",
    endDate: "2026-11-30",
  } as const;
  const byHand = { metric: null } as const;
  const checkin = (n: number, goalId: string, occurredOn: string, deletedAt: string | null) =>
    buildGoalCheckin({
      id: lifeId("e", 200 + n),
      goalId,
      occurredOn,
      createdAt: `${occurredOn}T19:00:00.000Z`,
      deletedAt,
    });
  return {
    goals: [
      goal(1, "Lire 10 livres", { ...year, metric: "books", targetCount: 10 }),
      goal(2, "Voir 5 films ou épisodes", { ...november, metric: "movies", targetCount: 5 }),
      goal(3, "Cuisiner 12 fois", { ...fourthQuarter, metric: "recipes", targetCount: 12 }),
      goal(4, "50 séances de sport", { ...year, metric: "fitness", targetCount: 50 }),
      goal(5, "Jouer 40 fois", { ...year, metric: "music_practice", targetCount: 40 }),
      goal(6, "Prendre soin des plantes cet été", {
        periodKind: "custom",
        startDate: "2026-06-21",
        endDate: "2026-09-22",
        metric: "plants",
        targetCount: 10,
      }),
      goal(7, "30 souvenirs", { ...year, metric: "souvenirs", targetCount: 30 }),
      goal(8, "Appeler mamie", {
        ...year,
        ...byHand,
        targetKind: "checkin_count",
        targetCount: 3,
      }),
      goal(9, "Repeindre la cuisine", {
        ...fourthQuarter,
        ...byHand,
        targetKind: "done",
        targetCount: null,
      }),
      goal(10, "Bouger en semaine 50", {
        periodKind: "week",
        startDate: "2026-12-07",
        endDate: "2026-12-13",
        metric: "fitness",
        targetCount: 3,
      }),
      goal(11, "Lire en 2027", {
        periodKind: "year",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        metric: "books",
        targetCount: 5,
      }),
      goal(12, "Objectif archivé", {
        ...november,
        metric: "books",
        targetCount: 1,
        status: "archived",
      }),
      goal(13, "Objectif supprimé", {
        ...november,
        metric: "books",
        targetCount: 1,
        deletedAt: DELETED_AT,
      }),
    ],
    checkins: [
      ...["2026-02-14", "2026-05-31", "2026-09-06", "2026-12-06"].map((day, n) =>
        checkin(n + 1, lifeId("e", 8), day, null),
      ),
      checkin(5, lifeId("e", 8), "2026-03-01", DELETED_AT),
      checkin(6, lifeId("e", 9), "2026-10-18", null),
    ],
    readingGoals: [
      { year: 2026, targetCount: 12 },
      { year: 2025, targetCount: 1 },
    ],
    watchGoals: [{ year: 2026, targetCount: 25 }],
  };
}

/**
 * Two evenings in three over the live books, a finish day, a deleted book's day, one kept for the
 * statistics alone and one removed (026).
 */
async function yearReadingDays(): Promise<ReadingDay[]> {
  const readable = [104, 1, 2, 105].map((n) => lifeId("1", n));
  const evenings = Array.from({ length: 330 }, (_, n) => n)
    .filter((n) => n % 3 !== 0)
    .map((n) =>
      buildReadingDay({
        bookId: readable[Math.floor(n / 90)]!,
        readOn: dayBefore(n),
        page: n % 2 === 0 ? 330 - n : null,
      }),
    );
  return Promise.all([
    ...evenings,
    buildReadingDay({ bookId: lifeId("1", 1), readOn: dayBefore(2), page: 410 }),
    buildReadingDay({ bookId: lifeId("1", 103), readOn: "2026-05-04" }),
    buildReadingDay({ bookId: lifeId("1", 104), readOn: "2026-12-06", insightsOnly: true }),
    buildReadingDay({
      bookId: lifeId("1", 105),
      readOn: "2026-12-08",
      deletedAt: "2026-12-08T21:00:00.000Z",
    }),
  ]);
}

/**
 * A year with every source and every case that counts differently: dated, undated and legacy
 * finishes, episodes, days of code held only by ideas, ideas of a deleted project, back-dated
 * souvenirs, rows deleted or dated tomorrow, reading days.
 */
export async function seededYear(): Promise<LifeRows> {
  return {
    items: [...yearBooks(), ...yearMovies(), ...yearTracksAndRecipes(), ...yearIdeas()],
    workouts: yearWorkouts(),
    ...yearMusic(),
    ...yearPlants(),
    ...(await yearCode()),
    souvenirs: yearSouvenirs(),
    achievements: [
      { title: "Semi-marathon", earnedOn: "2026-04-19", deletedAt: null },
      { title: "Notée par erreur", earnedOn: "2026-04-20", deletedAt: DELETED_AT },
    ].map((row, n) =>
      buildAchievement({
        ...row,
        id: lifeId("f", n + 1),
        origin: "manual",
        ruleId: null,
        ruleVersion: null,
        threshold: null,
      }),
    ),
    ...yearGoals(),
    readingDays: await yearReadingDays(),
  };
}

/**
 * Five years of a busy life (015 SC-002): a souvenir every other day, a book a week, a film every
 * three days, a recipe cooked twice a week, a réalisation a month. The e2e history ends on the real
 * `today`.
 */
export function fiveYears(today: string = LIFE_TODAY): LifeRows {
  const every = (step: number) => daysBack(today, Math.ceil((5 * 365) / step), step);
  return {
    ...emptyLife(),
    souvenirs: every(2).map((day, n) =>
      buildSouvenir({
        id: lifeId("d", n + 1),
        occurredOn: day,
        title: `Souvenir du ${day}`,
        favourite: n % 5 === 0,
      }),
    ),
    achievements: every(30).map((day, n) =>
      buildAchievement({ id: lifeId("f", n + 1), earnedOn: day, title: `Réalisation ${n}` }),
    ),
    items: [
      ...every(7).map((day, n) =>
        lifeItem("book", lifeId("1", n + 1), `Livre ${n}`, day, {
          status: "read",
          fieldsUpdatedAt: { read: `${day}T18:00:00.000Z` },
        }),
      ),
      ...every(3).map((day, n) =>
        lifeItem("movie", lifeId("2", n + 1), `Film ${n}`, day, {
          status: "watched",
          watchedAt: day,
        }),
      ),
      ...Array.from({ length: 20 }, (_, n) =>
        lifeItem("recipe", lifeId("4", n + 1), `Recette ${n}`, every(1).at(-1)!, {
          cookedDates: daysBack(every(1)[n]!, 26, 70),
        }),
      ),
    ],
  };
}

const times = <T>(count: number, make: (n: number) => T): T[] =>
  Array.from({ length: count }, (_, n) => make(n));

/**
 * A random history around `LIFE_TODAY` for the property tests, the same for the same `seed`: every
 * source, few enough days (`span`) for lines to meet, some rows deleted, some dated after today.
 */
export async function randomLife(seed: number, span = 40): Promise<LifeRows> {
  const random = seededRandom(seed);
  /** Mostly the last `span` days; one in twenty is one of the three days after today. */
  const day = () => dayBefore(random.int(20) === 0 ? -1 - random.int(3) : random.int(span));
  const some = (max: number) => random.int(max + 1);
  const deleted = () => (random.int(8) === 0 ? DELETED_AT : null);
  const instant = (on: string) => `${on}T${String(random.int(24)).padStart(2, "0")}:15:00.000Z`;

  const projects = times(3, (n) =>
    buildProject({ id: lifeId("c", n + 1), name: `Projet ${n + 1}`, deletedAt: deleted() }),
  );
  /** A project, one this device never saw, or none. */
  const projectOf = () => random.pick([null, null, lifeId("c", 99), ...projects.map((p) => p.id)]);

  const books = times(some(14), (n) => {
    const on = day();
    return lifeItem("book", lifeId("1", n + 1), `Livre ${n + 1}`, dayBefore(span), {
      deletedAt: deleted(),
      ...random.pick<ItemPatch>([
        { status: "read", finishedOn: on },
        { status: "read", fieldsUpdatedAt: { read: stampAt(instant(on)) } },
        { status: "read", finishDateUnknown: true },
        { status: "reading" },
      ]),
    });
  });
  const movies = times(some(12), (n) =>
    lifeItem("movie", lifeId("2", n + 1), `Film ${n + 1}`, dayBefore(span), {
      deletedAt: deleted(),
      ...random.pick<ItemPatch>([
        { status: "watched", mediaKind: "film", watchedAt: day() },
        {
          status: "to_watch",
          mediaKind: "series",
          episodeProgress: Object.fromEntries(
            times(some(5), (e) => [`S1E${e + 1}`, { watchedAt: day() }]),
          ),
        },
      ]),
    }),
  );
  const tracks = times(some(6), (n) =>
    lifeItem("music_track", lifeId("3", n + 1), `Morceau ${n + 1}`, dayBefore(span), {
      status: "listened",
      deletedAt: deleted(),
      fieldsUpdatedAt: { status: stampAt(instant(day())) },
    }),
  );
  const recipes = times(some(5), (n) =>
    lifeItem("recipe", lifeId("4", n + 1), `Recette ${n + 1}`, dayBefore(span), {
      deletedAt: deleted(),
      cookedDates: [...new Set(times(some(6), day))].sort(),
    }),
  );
  const ideas = times(some(20), (n) => {
    const on = day();
    const patch = { projectId: projectOf(), deletedAt: deleted() };
    return random.int(4) === 0
      ? lifeItem("idea", lifeId("5", n + 1), `Idée ${n + 1}`, on, { ...patch, status: "open" })
      : realizedIdea(n + 1, `Idée ${n + 1}`, on, patch);
  });

  const readingDays = new Map<string, ReadingDay>();
  for (const book of books) {
    for (const readOn of new Set([...times(some(5), day), book.finishedOn ?? day()])) {
      const row = await buildReadingDay({
        bookId: book.id,
        readOn,
        page: random.int(3) === 0 ? null : random.int(400),
        insightsOnly: random.int(10) === 0,
        deletedAt: deleted(),
      });
      readingDays.set(row.id, row);
    }
  }
  const progress = new Map<string, CodeProgress>();
  for (const project of projects) {
    for (const progressOn of new Set(times(some(10), day))) {
      const row = await buildProgress({
        projectId: project.id,
        progressOn,
        note: random.int(2) === 0 ? "Refonte" : null,
        deletedAt: deleted(),
      });
      progress.set(row.id, row);
    }
  }
  const parent = lifeId("7", 1);
  return {
    items: [...books, ...movies, ...tracks, ...recipes, ...ideas],
    workouts: times(some(14), (n) => {
      const on = day();
      return workoutLog({
        id: lifeId("6", n + 1),
        calendarDate: on,
        completedAt: instant(on),
        status: random.int(8) === 0 ? "abandoned" : "completed",
        deletedAt: deleted(),
      } as Parameters<typeof workoutLog>[0]);
    }),
    compositions: times(some(4), (n) => ({
      id: lifeId("7", n + 1),
      title: `Composition ${n + 1}`,
      status: "finished",
      finishedAt: day(),
      releasedOn: random.int(2) === 0 ? day() : null,
      deletedAt: deleted(),
    })),
    compositionSessions: times(some(8), (n) => ({
      id: lifeId("8", n + 1),
      compositionId: parent,
      compositionTitle: "Composition 1",
      date: day(),
      startedAt: null,
      durationMinutes: random.int(2) === 0 ? null : random.int(120),
      stage: random.pick(["idea", "mixing", null] as const),
    })),
    djSets: times(some(2), (n) => ({
      id: lifeId("8", 101 + n),
      title: `Set ${n + 1}`,
      status: random.pick(["performed", "planned"] as const),
      performedAt: day(),
      deletedAt: deleted(),
    })),
    practiceLogs: times(some(8), (n) => ({
      id: lifeId("8", 201 + n),
      practicedAt: day(),
      practiceKind: random.pick(["structured", "improvisation"] as const),
      deletedAt: deleted(),
    })),
    careEvents: times(some(10), (n) => ({
      id: lifeId("b", n + 1),
      plantId: lifeId("b", 901),
      occurredAt: day(),
      title: "Monstera",
      subtitleKey: "plants.care.water",
      parentDeleted: random.int(8) === 0,
    })),
    milestones: times(some(2), (n) => ({
      id: lifeId("b", 201 + n),
      cultureId: lifeId("b", 902),
      occurredAt: day(),
      title: "Tomates",
      subtitleKey: "plants.milestone.harvest",
      parentDeleted: random.int(8) === 0,
    })),
    projects,
    progress: [...progress.values()],
    souvenirs: times(some(14), (n) =>
      buildSouvenir({
        id: lifeId("d", n + 1),
        title: `Souvenir ${n + 1}`,
        occurredOn: day(),
        favourite: random.int(3) === 0,
        deletedAt: deleted(),
      }),
    ),
    achievements: times(some(4), (n) =>
      buildAchievement({
        id: lifeId("f", n + 1),
        title: `Réalisation ${n + 1}`,
        earnedOn: day(),
        deletedAt: deleted(),
      }),
    ),
    goals: times(some(3), (n) =>
      buildGoal({
        id: lifeId("e", n + 1),
        title: `Objectif ${n + 1}`,
        periodKind: "custom",
        startDate: dayBefore(span),
        endDate: dayBefore(-10),
        metric: random.pick(["books", "movies", "fitness", "souvenirs"] as const),
        targetCount: 1 + random.int(5),
        deletedAt: deleted(),
      }),
    ),
    checkins: [],
    readingDays: [...readingDays.values()],
    readingGoals: [],
    watchGoals: [],
  };
}
