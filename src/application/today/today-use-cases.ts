import type { ResurfacedIdea, ResurfacingUseCase } from "@/application/ideas/resurfacing-use-case";
import type { BookQuoteRepository } from "@/application/ports/book-quote-repository";
import type { ItemQuery, ItemRepository } from "@/application/ports/item-repository";
import type { MovieQuoteRepository } from "@/application/ports/movie-quote-repository";
import type { ReadingDayStore } from "@/application/ports/reading-days-repositories";
import {
  createReadingDaysQuery,
  type ReadingDayLine,
  type ReadingDaysQuery,
} from "@/application/reading-days/reading-days-query";
import type { RecapDeps } from "@/application/recap/contributor-types";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import { pickDailyQuote, quoteCandidates, type DailyQuote } from "@/application/today/daily-quote";
import { greetingFor, type TodayGreeting } from "@/application/today/greeting";
import {
  IN_PROGRESS_LIMIT,
  selectInProgress,
  selectTodayWorkout,
  type InProgressCard,
  type InProgressReading,
  type InProgressWorkoutCard,
} from "@/application/today/in-progress";
import type { FitnessWorkoutRepository } from "@/application/ports/fitness-workout-repository";
import {
  compositionTodayCards,
  type CompositionFocusCard,
  type CompositionStallCard,
  type CompositionTodayCards,
  type CompositionTodaySource,
} from "@/application/music-practice/composition-focus";
import type { MusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { compositionSessionRecapRows } from "@/application/music-practice/practice-recap-query";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessSkipRecord, FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { loadWeekSentence, type WeekSentence } from "@/application/today/week-sentence";
import { isFreeIdea } from "@/domain/ideas/project-ideas";
import type { Item } from "@/domain/item";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { ProjectSummary } from "@/application/code-projects/derived";
import { projectIdeaGlances, type ProjectIdeaGlance } from "@/domain/ideas/project-ideas";
import {
  hasLiveProject,
  selectTodayProjects,
  type TodayCodeProjectsSource,
} from "@/application/code-projects/today-projects";

/** Sport's planning, for the « En cours » workout tile (019 FR-064); workouts come from `recap`. */
export type TodayFitnessSource = {
  plannedOn(calendarDate: string): Promise<FitnessScheduledSession[]>;
  template(id: string): Promise<FitnessSessionTemplate | undefined>;
  skips(): Promise<FitnessSkipRecord[]>;
};

export type TodayDeps = {
  items: Pick<ItemRepository, "query">;
  /** Récap (011) sources other than items; items come from the snapshot read once. */
  recap: Omit<RecapDeps, "items">;
  bookQuotes: Pick<BookQuoteRepository, "listAll">;
  movieQuotes: Pick<MovieQuoteRepository, "listAll">;
  /** Only asked when there is no item, to tell a new account from one with only souvenirs. */
  souvenirs: { list(): Promise<readonly { deletedAt: string | null }[]> };
  /** Projets de code (020 FR-024); without it the « Projets » block stays empty. */
  codeProjects?: TodayCodeProjectsSource;
  now: () => number;
  timeZone?: string;
  /** 021 US3: today's idea and its claim; without it Aujourd'hui shows no idea. */
  resurfacing?: Pick<ResurfacingUseCase, "resurface">;
  /** 019 FR-064: without it « En cours » has no workout tile. */
  fitness?: TodayFitnessSource;
  /** 022 US3: compositions and their sessions; without it « En cours » has no focus tile. */
  compositions?: CompositionTodaySource;
  /** 026: without it no tile is marked as read today and « Ta semaine » has no reading days. */
  readingDays?: Pick<ReadingDayStore, "list" | "listByBook">;
};

/** A project of the « Projets » block, with its next idea when it has open ideas (024 FR-019). */
export type TodayProject = ProjectSummary & { ideas?: ProjectIdeaGlance };

/** Everything Aujourd'hui shows from local data; each block is null/empty when it has nothing to say. */
export type TodaySnapshot = {
  greeting: TodayGreeting;
  inProgress: InProgressCard[];
  /** « Projets » (020 FR-024): up to 3 recent live projects. */
  projects: TodayProject[];
  week: WeekSentence | null;
  quote: DailyQuote | null;
  /** No item and no souvenir yet: the welcome card replaces the empty blocks (FR-044). */
  newAccount: boolean;
  /** 021 US3: « Il y a un mois, tu as noté… », null when the rule shows nothing today. */
  resurfacedIdea: ResurfacedIdea | null;
  /** 019 FR-064: the séance in progress or planned today, first in « En cours ». */
  workout: InProgressWorkoutCard | null;
  /** 022 US3: the composition in focus, above the « En cours » grid. */
  compositionFocus: CompositionFocusCard | null;
  /** 022 US5: « Une composition au repos », after Ta semaine and the resurfaced idea. */
  compositionStall: CompositionStallCard | null;
  /** A stall card showed today, even if answered since: the 014 block may yield to it (FR-069). */
  compositionStallToday: boolean;
};

export type TodayUseCases = {
  load(): Promise<TodaySnapshot>;
};

/** 024 FR-019: each listed project with open ideas carries its glance (« Prochaine : … »). */
function withNextIdeas(projects: ProjectSummary[], items: readonly Item[]): TodayProject[] {
  if (projects.length === 0) return projects;
  const glances = projectIdeaGlances(items);
  return projects.map((summary) => {
    const ideas = glances.get(summary.project.id);
    return ideas === undefined ? summary : { ...summary, ideas };
  });
}

/** Answers `query` from items already in memory, so the récap contributors cost no extra read. */
export function snapshotItemQuery(items: readonly Item[]): Pick<ItemRepository, "query"> {
  return {
    async query(query: ItemQuery = {}) {
      return items.filter(
        (item) =>
          (query.includeDeleted === true || item.deletedAt === null) &&
          (query.type === undefined || item.type === query.type) &&
          (query.status === undefined || item.status === query.status),
      );
    },
  };
}

/**
 * 024 FR-011: the rows resurfacing may pick from, without the ideas of a live project (archived
 * included). An idea whose project is not live here is free (orphan rule).
 */
function withoutProjectIdeas(rows: readonly Item[], projects: readonly CodeProject[]): Item[] {
  const live = new Set(
    projects.filter((project) => project.deletedAt === null).map((project) => project.id),
  );
  return rows.filter((row) => row.type !== "idea" || isFreeIdea(row, live));
}

/** The repository with `list` answered by one read already under way (Aujourd'hui, SC-010). */
function withSharedList(
  repository: FitnessWorkoutRepository,
  rows: Promise<FitnessWorkoutLog[]>,
): FitnessWorkoutRepository {
  const shared = Object.create(repository) as FitnessWorkoutRepository;
  shared.list = () => rows.then((list) => [...list]);
  return shared;
}

type CompositionRows = { compositions: MusicComposition[]; sessions: CompositionSession[] };

/** The récap source with its compositions answered by the focus read (SC-010: one read). */
function withSharedCompositions(
  repository: MusicPracticeRecapRepository,
  rows: Promise<CompositionRows | null>,
): MusicPracticeRecapRepository {
  const shared = Object.create(repository) as MusicPracticeRecapRepository;
  shared.listCompositions = () =>
    rows.then((read) =>
      read === null
        ? repository.listCompositions()
        : read.compositions.filter((row) => row.deletedAt === null),
    );
  // 022 FR-077: « séances de composition » from the same read.
  shared.listCompositionSessions = () =>
    rows.then((read) =>
      read === null
        ? (repository.listCompositionSessions?.() ?? Promise.resolve([]))
        : compositionSessionRecapRows(read.compositions, read.sessions),
    );
  return shared;
}

export function createTodayUseCases(deps: TodayDeps): TodayUseCases {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  /** Reads a séance's planning only when nothing is in progress and something is planned today. */
  async function loadWorkout(
    workoutRows: Promise<FitnessWorkoutLog[]>,
    dateKey: string,
  ): Promise<InProgressWorkoutCard | null> {
    const fitness = deps.fitness;
    if (fitness === undefined) return null;
    try {
      const [workouts, planned] = await Promise.all([workoutRows, fitness.plannedOn(dateKey)]);
      const plannedToday = planned.filter((row) => row.deletedAt === null);
      const live = workouts.some((log) => log.status === "in_progress" && log.deletedAt === null);
      if (live || plannedToday.length === 0) {
        return selectTodayWorkout({
          workouts,
          plannedToday: [],
          templates: [],
          skips: [],
          dateKey,
        });
      }
      const ids = [...new Set(plannedToday.map((row) => row.sessionTemplateId))];
      const [templates, skips] = await Promise.all([
        Promise.all(ids.map((id) => fitness.template(id))),
        fitness.skips(),
      ]);
      return selectTodayWorkout({
        workouts,
        plannedToday,
        templates: templates.filter((row) => row !== undefined),
        skips,
        dateKey,
      });
    } catch (error) {
      // A local read; if it fails the other blocks still show.
      console.error("Aujourd'hui: workout tile failed", error);
      return null;
    }
  }

  /** The week's reading days (026) over the items already read; none when the read fails. */
  function weekReadingDays(items: readonly Item[]): Pick<ReadingDaysQuery, "list"> | undefined {
    const days = deps.readingDays;
    if (days === undefined) return undefined;
    const query = createReadingDaysQuery({
      items: snapshotItemQuery(items),
      days: { list: (range) => days.list(range), subscribe: () => () => undefined },
      timeZone,
    });
    return {
      list: (range) =>
        query.list(range).catch((error: unknown): ReadingDayLine[] => {
          // A local read; if it fails the other parts of the sentence still show.
          console.error("Aujourd'hui: reading days failed", error);
          return [];
        }),
    };
  }

  /** The reading days of each book « En cours »: the tiles' state and their order (026). */
  async function loadInProgressReading(
    items: readonly Item[],
    today: string,
  ): Promise<InProgressReading | undefined> {
    const days = deps.readingDays;
    if (days === undefined) return undefined;
    const books = items.filter((item) => item.type === "book" && item.status === "reading");
    try {
      const rows = await Promise.all(
        books.map(async ({ id }) => [id, await days.listByBook(id)] as const),
      );
      return { today, rows: new Map(rows) };
    } catch (error) {
      // A local read; if it fails the tiles still show, unmarked.
      console.error("Aujourd'hui: reading days failed", error);
      return undefined;
    }
  }

  async function loadQuote(items: readonly Item[], dateKey: string): Promise<DailyQuote | null> {
    const [bookQuotes, movieQuotes] = await Promise.all([
      deps.bookQuotes.listAll(),
      deps.movieQuotes.listAll(),
    ]);
    return pickDailyQuote(quoteCandidates(bookQuotes, movieQuotes, items), dateKey);
  }

  async function loadResurfacedIdea(
    rows: readonly Item[],
    dateKey: string,
  ): Promise<ResurfacedIdea | null> {
    if (deps.resurfacing === undefined) return null;
    try {
      return await deps.resurfacing.resurface(rows, dateKey);
    } catch (error) {
      // The claim is a local write; if it fails the other blocks still show.
      console.error("Aujourd'hui: idea resurfacing failed", error);
      return null;
    }
  }

  async function readCompositions(): Promise<CompositionRows | null> {
    if (deps.compositions === undefined) return null;
    try {
      const [compositions, sessions] = await Promise.all([
        deps.compositions.listCompositions(),
        deps.compositions.listSessions(),
      ]);
      return { compositions, sessions };
    } catch (error) {
      // A local read; if it fails the other blocks still show.
      console.error("Aujourd'hui: composition read failed", error);
      return null;
    }
  }

  /** The focus tile and the stall card; a new stall card writes today on its composition (S6). */
  async function loadCompositionCards(
    rows: Promise<CompositionRows | null>,
    dateKey: string,
  ): Promise<Omit<CompositionTodayCards, "claim">> {
    const none = { focus: null, stall: null, stallToday: false };
    const read = await rows;
    if (read === null) return none;
    let cards: CompositionTodayCards;
    try {
      cards = await compositionTodayCards({ today: dateKey, ...read });
    } catch (error) {
      console.error("Aujourd'hui: composition cards failed", error);
      return none;
    }
    if (cards.claim && cards.stall !== null && deps.compositions?.claimStallReminder) {
      try {
        await deps.compositions.claimStallReminder(cards.stall.compositionId, dateKey);
      } catch (error) {
        // The card still shows; the next opening claims again.
        console.error("Aujourd'hui: stall claim failed", error);
      }
    }
    return { focus: cards.focus, stall: cards.stall, stallToday: cards.stallToday };
  }

  async function hasSouvenirs(): Promise<boolean> {
    const rows = await deps.souvenirs.list();
    return rows.some((row) => row.deletedAt === null);
  }

  async function loadCodeProjects(): Promise<{
    projects: CodeProject[];
    progress: CodeProgress[];
  }> {
    if (deps.codeProjects === undefined) return { projects: [], progress: [] };
    const [projects, progress] = await Promise.all([
      deps.codeProjects.listProjects(),
      deps.codeProjects.listProgress(),
    ]);
    return { projects, progress };
  }

  return {
    async load() {
      const greeting = greetingFor(deps.now(), timeZone);
      // One read of the workouts feeds Ta semaine and the Sport tile of En cours (019 FR-064).
      const workoutRows = deps.recap.fitnessWorkouts.list();
      // One read of the compositions feeds the focus tile (022) and Ta semaine.
      const compositionRows = readCompositions();
      const recap = {
        ...deps.recap,
        fitnessWorkouts: withSharedList(deps.recap.fitnessWorkouts, workoutRows),
        musicPractice:
          deps.compositions === undefined
            ? deps.recap.musicPractice
            : withSharedCompositions(deps.recap.musicPractice, compositionRows),
      };
      // One read of the items feeds every block: En cours, Ta semaine, the quote titles. Deleted
      // rows are read too, for the idea resurfacing rule only (021 FR-034). Projects (020) are
      // read alongside.
      const [rows, code, workout] = await Promise.all([
        deps.items.query({ includeDeleted: true }),
        loadCodeProjects(),
        loadWorkout(workoutRows, greeting.dateKey),
      ]);
      const items = rows.filter((item) => item.deletedAt === null);
      const [week, quote, hasContent, resurfacedIdea, compositions, reading] = await Promise.all([
        loadWeekSentence(
          { ...recap, items: snapshotItemQuery(items) },
          greeting.dateKey,
          timeZone,
          weekReadingDays(items),
        ),
        loadQuote(items, greeting.dateKey),
        items.length > 0 || hasLiveProject(code.projects)
          ? Promise.resolve(true)
          : // 022: a live composition is content too, read from the same rows.
            compositionRows.then((read) =>
              read?.compositions.some((row) => row.deletedAt === null) ? true : hasSouvenirs(),
            ),
        // 024 FR-011: a live project's ideas live on its page, never resurfaced.
        loadResurfacedIdea(withoutProjectIdeas(rows, code.projects), greeting.dateKey),
        loadCompositionCards(compositionRows, greeting.dateKey),
        loadInProgressReading(items, greeting.dateKey),
      ]);
      return {
        greeting,
        // At most four cards in all: the workout tile takes one (016 US7 scenario 2).
        inProgress: selectInProgress(
          items,
          workout === null ? IN_PROGRESS_LIMIT : IN_PROGRESS_LIMIT - 1,
          reading,
        ),
        // 024: a project idea realized on a day counts as a progress of its project.
        projects: withNextIdeas(
          selectTodayProjects(code.projects, code.progress, greeting.dateKey, items),
          items,
        ),
        week,
        quote,
        newAccount: !hasContent,
        resurfacedIdea,
        workout,
        compositionFocus: compositions.focus,
        compositionStall: compositions.stall,
        compositionStallToday: compositions.stallToday,
      };
    },
  };
}
