import { createIndexedDbBookQuoteRepository } from "@/adapters/indexeddb/book-quote-repository";
import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbFitnessScheduledSessionRepository } from "@/adapters/indexeddb/fitness-scheduled-session-repository";
import { createIndexedDbFitnessSessionTemplateRepository } from "@/adapters/indexeddb/fitness-session-template-repository";
import { createIndexedDbFitnessSkipRepository } from "@/adapters/indexeddb/fitness-skip-repository";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbMovieQuoteRepository } from "@/adapters/indexeddb/movie-quote-repository";
import { createIndexedDbMusicPracticeCompositionRepository } from "@/adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeCompositionSessionRepository } from "@/adapters/indexeddb/music-practice-composition-session-repository";
import { createIndexedDbPlantsGardenCareEventRepository } from "@/adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "@/adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "@/adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "@/adapters/indexeddb/plants-garden-plant-repository";
import { createIndexedDbReadingDayStore } from "@/adapters/indexeddb/reading-days-repository";
import { createPlantsRecapRepository } from "@/application/plants-garden/plants-recap-query";
import { createClientMusicPracticeRecap } from "./client-music-practice-recap";
import { createClientCodeProjectsRecap } from "./client-code-projects-recap";
import { createTodayUseCases, type TodayUseCases } from "@/application/today/today-use-cases";
import {
  createResurfacingUseCase,
  type ResurfacingUseCase,
} from "@/application/ideas/resurfacing-use-case";
import {
  getCodeProgressUseCases,
  getCodeProjectUseCases,
  getCompositionSessionUseCases,
  getMusicCompositionUseCases,
  getIdeaUseCases,
  getItemUseCases,
  getReadingDaysQuery,
  getSouvenirUseCases,
} from "./client";

const MUNI_DB = "muni";

let todayUseCases: Promise<TodayUseCases> | undefined;
let resurfacingUseCase: Promise<ResurfacingUseCase> | undefined;

/**
 * 021 US3: today's idea on Aujourd'hui and the card's answers. Writes go through the app's item
 * use cases, so « Réalisée » celebrates like any other single-item action.
 */
export function getResurfacingUseCase(): Promise<ResurfacingUseCase> {
  resurfacingUseCase ??= Promise.all([getIdeaUseCases(), getItemUseCases()]).then(
    ([ideas, items]) => createResurfacingUseCase({ ideas, items }),
  );
  return resurfacingUseCase;
}

async function buildTodayUseCases(): Promise<TodayUseCases> {
  const db = await openMuniDb(MUNI_DB);
  const codeProjects = createIndexedDbCodeProjectsStores(db);
  const fitnessScheduled = createIndexedDbFitnessScheduledSessionRepository(db);
  const fitnessTemplates = createIndexedDbFitnessSessionTemplateRepository(db);
  const fitnessSkips = createIndexedDbFitnessSkipRepository(db);
  const compositions = createIndexedDbMusicPracticeCompositionRepository(db);
  const compositionSessions = createIndexedDbMusicPracticeCompositionSessionRepository(db);
  return createTodayUseCases({
    items: createIndexedDbItemRepository(db),
    // Same récap sources as client-recap (011), music practice included.
    recap: {
      fitnessWorkouts: createIndexedDbFitnessWorkoutRepository(db),
      musicPractice: createClientMusicPracticeRecap(db),
      plants: createPlantsRecapRepository({
        plants: createIndexedDbPlantsGardenPlantRepository(db),
        careEvents: createIndexedDbPlantsGardenCareEventRepository(db),
        cultures: createIndexedDbPlantsGardenCultureRepository(db),
        milestones: createIndexedDbPlantsGardenMilestoneRepository(db),
      }),
      codeProjects: createClientCodeProjectsRecap(db),
    },
    bookQuotes: createIndexedDbBookQuoteRepository(db),
    movieQuotes: createIndexedDbMovieQuoteRepository(db),
    souvenirs: createIndexedDbMemoriesGrowthStores(db).souvenirs,
    // Projets de code (020 FR-024): live rows only.
    codeProjects: {
      listProjects: () => codeProjects.projects.list(),
      listProgress: () => codeProjects.progress.list(),
    },
    // 026: « Ta semaine », and the tiles' state and order.
    readingDays: createIndexedDbReadingDayStore(db),
    now: () => Date.now(),
    resurfacing: {
      resurface: async (rows, today) => (await getResurfacingUseCase()).resurface(rows, today),
    },
    // 019 FR-064: the « En cours » workout tile; workouts come from the récap's read above.
    fitness: {
      plannedOn: (calendarDate) => fitnessScheduled.listForDate(calendarDate),
      template: (id) => fitnessTemplates.get(id),
      skips: () => fitnessSkips.list(),
    },
    // 022 US3: the focus composition; this read also feeds Ta semaine.
    compositions: {
      listCompositions: () => compositions.listAll(),
      listSessions: () => compositionSessions.listAll(),
      claimStallReminder: async (id, day) =>
        (await getMusicCompositionUseCases()).claimStallReminder(id, day),
    },
  });
}

/** Aujourd'hui (016 US7): every block from local IndexedDB data, offline. */
export function getTodayUseCases(): Promise<TodayUseCases> {
  todayUseCases ??= buildTodayUseCases();
  return todayUseCases;
}

/**
 * Calls `listener` when items, souvenirs, code projects, compositions or reading days change on
 * this device or arrive through sync, so Aujourd'hui follows quick-add and the first pull after
 * sign-in. Returns the unsubscribe.
 */
export async function subscribeToday(listener: () => void): Promise<() => void> {
  const [
    items,
    souvenirs,
    codeProjects,
    codeProgress,
    compositions,
    compositionSessions,
    readingDays,
  ] = await Promise.all([
    getItemUseCases(),
    getSouvenirUseCases(),
    getCodeProjectUseCases(),
    getCodeProgressUseCases(),
    getMusicCompositionUseCases(),
    getCompositionSessionUseCases(),
    getReadingDaysQuery(),
  ]);
  const unsubscribers = [
    items.subscribe(listener),
    souvenirs.subscribe(listener),
    codeProjects.subscribe(listener),
    codeProgress.subscribe(listener),
    // 022: the focus tile follows sessions, pins and stages, here or synced.
    compositions.subscribe(listener),
    compositionSessions.subscribe(listener),
    // 026: a day marked or removed, here or synced (the reload gathers calls close together).
    readingDays.subscribe(listener),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
