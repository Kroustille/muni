import type { ResurfacedIdea, ResurfacingUseCase } from "@/application/ideas/resurfacing-use-case";
import type { BookQuoteRepository } from "@/application/ports/book-quote-repository";
import type { ItemQuery, ItemRepository } from "@/application/ports/item-repository";
import type { MovieQuoteRepository } from "@/application/ports/movie-quote-repository";
import type { RecapDeps } from "@/application/recap/contributor-types";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import { pickDailyQuote, quoteCandidates, type DailyQuote } from "@/application/today/daily-quote";
import { greetingFor, type TodayGreeting } from "@/application/today/greeting";
import { selectInProgress, type InProgressCard } from "@/application/today/in-progress";
import { loadWeekSentence, type WeekSentence } from "@/application/today/week-sentence";
import type { Item } from "@/domain/item";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { ProjectSummary } from "@/application/code-projects/derived";
import {
  hasLiveProject,
  selectTodayProjects,
  type TodayCodeProjectsSource,
} from "@/application/code-projects/today-projects";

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
};

/** Everything Aujourd'hui shows from local data; each block is null/empty when it has nothing to say. */
export type TodaySnapshot = {
  greeting: TodayGreeting;
  inProgress: InProgressCard[];
  /** « Projets » (020 FR-024): up to 3 recent live projects. */
  projects: ProjectSummary[];
  week: WeekSentence | null;
  quote: DailyQuote | null;
  /** No item and no souvenir yet: the welcome card replaces the empty blocks (FR-044). */
  newAccount: boolean;
  /** 021 US3: « Il y a un mois, tu as noté… », null when the rule shows nothing today. */
  resurfacedIdea: ResurfacedIdea | null;
};

export type TodayUseCases = {
  load(): Promise<TodaySnapshot>;
};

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

export function createTodayUseCases(deps: TodayDeps): TodayUseCases {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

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
      // One read of the items feeds every block: En cours, Ta semaine, the quote titles. Deleted
      // rows are read too, for the idea resurfacing rule only (021 FR-034). Projects (020) are
      // read alongside.
      const [rows, code] = await Promise.all([
        deps.items.query({ includeDeleted: true }),
        loadCodeProjects(),
      ]);
      const items = rows.filter((item) => item.deletedAt === null);
      const [week, quote, hasContent, resurfacedIdea] = await Promise.all([
        loadWeekSentence(
          { ...deps.recap, items: snapshotItemQuery(items) },
          greeting.dateKey,
          timeZone,
        ),
        loadQuote(items, greeting.dateKey),
        items.length > 0 || hasLiveProject(code.projects) ? Promise.resolve(true) : hasSouvenirs(),
        loadResurfacedIdea(rows, greeting.dateKey),
      ]);
      return {
        greeting,
        inProgress: selectInProgress(items),
        projects: selectTodayProjects(code.projects, code.progress, greeting.dateKey),
        week,
        quote,
        newAccount: !hasContent,
        resurfacedIdea,
      };
    },
  };
}
