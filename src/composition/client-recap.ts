import { openMuniDb } from "@/adapters/indexeddb/db";
const MUNI_DB = "muni";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbPlantsGardenCareEventRepository } from "@/adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "@/adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "@/adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "@/adapters/indexeddb/plants-garden-plant-repository";
import { createPlantsRecapRepository } from "@/application/plants-garden/plants-recap-query";
import { createRecapUseCases, type RecapUseCases } from "@/application/recap/recap-use-cases";
import type { HighlightsPeriod } from "@/application/memories-growth/highlights";
import { createClientMusicPracticeRecap } from "./client-music-practice-recap";
import { createClientCodeProjectsRecap } from "./client-code-projects-recap";
import {
  recordRecipeCooked,
  type RecordRecipeCookedInput,
} from "@/application/recipes/record-cooked";
import { getItemUseCases, getMemoriesHighlightsQuery } from "./client";

let recapUseCases: Promise<RecapUseCases> | undefined;

async function buildRecapDeps() {
  const db = await openMuniDb(MUNI_DB);
  const items = createIndexedDbItemRepository(db);
  return {
    items,
    fitnessWorkouts: createIndexedDbFitnessWorkoutRepository(db),
    musicPractice: createClientMusicPracticeRecap(db),
    plants: createPlantsRecapRepository({
      plants: createIndexedDbPlantsGardenPlantRepository(db),
      careEvents: createIndexedDbPlantsGardenCareEventRepository(db),
      cultures: createIndexedDbPlantsGardenCultureRepository(db),
      milestones: createIndexedDbPlantsGardenMilestoneRepository(db),
    }),
    codeProjects: createClientCodeProjectsRecap(db),
    // 015 US6 « Moments forts »: souvenirs and goals live in the app context (goal progress).
    highlights: {
      forPeriod: async (period: HighlightsPeriod) =>
        (await getMemoriesHighlightsQuery()).forPeriod(period),
    },
  };
}

export function getRecapUseCases(): Promise<RecapUseCases> {
  recapUseCases ??= buildRecapDeps().then((deps) => createRecapUseCases(deps));
  return recapUseCases;
}

/**
 * Through the app's item use cases: the cook is stamped by the device clock, serialized with the
 * other item writes and sync answers, and wakes the sync like any other local write.
 */
export async function recordRecipeCookedOnClient(input: RecordRecipeCookedInput) {
  return recordRecipeCooked(await getItemUseCases(), input);
}
