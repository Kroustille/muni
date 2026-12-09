import { createIndexedDbBookQuoteRepository } from "@/adapters/indexeddb/book-quote-repository";
import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbMovieQuoteRepository } from "@/adapters/indexeddb/movie-quote-repository";
import { createIndexedDbPlantsGardenCareEventRepository } from "@/adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "@/adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "@/adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "@/adapters/indexeddb/plants-garden-plant-repository";
import { createPlantsRecapRepository } from "@/application/plants-garden/plants-recap-query";
import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { createTodayUseCases, type TodayUseCases } from "@/application/today/today-use-cases";
import { getItemUseCases, getSouvenirUseCases } from "./client";

const MUNI_DB = "muni";

let todayUseCases: Promise<TodayUseCases> | undefined;

async function buildTodayUseCases(): Promise<TodayUseCases> {
  const db = await openMuniDb(MUNI_DB);
  return createTodayUseCases({
    items: createIndexedDbItemRepository(db),
    // Same récap sources as client-recap (011): music practice stays server-side for now.
    recap: {
      fitnessWorkouts: createIndexedDbFitnessWorkoutRepository(db),
      musicPractice: emptyMusicPracticeRecapRepository,
      plants: createPlantsRecapRepository({
        plants: createIndexedDbPlantsGardenPlantRepository(db),
        careEvents: createIndexedDbPlantsGardenCareEventRepository(db),
        cultures: createIndexedDbPlantsGardenCultureRepository(db),
        milestones: createIndexedDbPlantsGardenMilestoneRepository(db),
      }),
    },
    bookQuotes: createIndexedDbBookQuoteRepository(db),
    movieQuotes: createIndexedDbMovieQuoteRepository(db),
    souvenirs: createIndexedDbMemoriesGrowthStores(db).souvenirs,
    now: () => Date.now(),
  });
}

/** Aujourd'hui (016 US7): every block from local IndexedDB data, offline. */
export function getTodayUseCases(): Promise<TodayUseCases> {
  todayUseCases ??= buildTodayUseCases();
  return todayUseCases;
}

/**
 * Calls `listener` when items or souvenirs change on this device or arrive through sync, so
 * Aujourd'hui follows quick-add and the first pull after sign-in. Returns the unsubscribe.
 */
export async function subscribeToday(listener: () => void): Promise<() => void> {
  const [items, souvenirs] = await Promise.all([getItemUseCases(), getSouvenirUseCases()]);
  const unsubscribers = [items.subscribe(listener), souvenirs.subscribe(listener)];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
