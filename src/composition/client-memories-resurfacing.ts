import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbFitnessWorkoutRepository } from "../adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbMemoriesDeviceStore } from "../adapters/indexeddb/memories-device-store";
import { createIndexedDbPlantsGardenCareEventRepository } from "../adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "../adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "../adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "../adapters/indexeddb/plants-garden-plant-repository";
import {
  createDomainEventsQuery,
  type DomainEventsQuery,
} from "../application/memories-growth/domain-events";
import {
  createOnThisDayUseCases,
  type OnThisDayUseCases,
} from "../application/memories-growth/on-this-day";
import {
  createTimelineUseCases,
  type TimelineDeps,
  type TimelineUseCases,
} from "../application/memories-growth/timeline";
import type { ItemRepository, Unsubscribe } from "../application/ports/item-repository";
import type { MemoriesGrowthLocalStores } from "../application/ports/memories-growth-repositories";
import { createClientMusicPracticeRecap } from "./client-music-practice-recap";
import { createClientCodeProjectsRecap } from "./client-code-projects-recap";
import { createPlantsRecapRepository } from "../application/plants-garden/plants-recap-query";
import type { RecapDeps } from "../application/recap/contributor-types";

export type ClientMemoriesResurfacingBundle = {
  /** Fil de vie (015 US2). */
  timelineUseCases: TimelineUseCases;
  /** Ce jour-là (015 US4). */
  onThisDayUseCases: OnThisDayUseCases;
  /** The récap domain events behind Fil de vie, also counted by Réalisations (015 US5). */
  domainEvents: DomainEventsQuery;
};

/**
 * Fil de vie and Ce jour-là over local data only. Domain events come from the same sources as
 * Récap (`client-recap.ts`), so both screens always agree.
 */
export function wireClientMemoriesResurfacing(deps: {
  db: MuniDb;
  /** The item repository writes go through, so its notifications refresh the timeline. */
  items: ItemRepository;
  stores: MemoriesGrowthLocalStores;
  /** Further change notifications (plants…) that should refresh the visible months. */
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
  /** Goals reached in a range (015 US3 `GoalUseCases.listCompleted`). */
  completedGoals?: TimelineDeps["completedGoals"];
  /** 026: the days a book was read, and their own change notifications. */
  readingDays?: TimelineDeps["readingDays"];
  now: () => number;
}): ClientMemoriesResurfacingBundle {
  const recapDeps: RecapDeps = {
    items: deps.items,
    fitnessWorkouts: createIndexedDbFitnessWorkoutRepository(deps.db),
    musicPractice: createClientMusicPracticeRecap(deps.db),
    plants: createPlantsRecapRepository({
      plants: createIndexedDbPlantsGardenPlantRepository(deps.db),
      careEvents: createIndexedDbPlantsGardenCareEventRepository(deps.db),
      cultures: createIndexedDbPlantsGardenCultureRepository(deps.db),
      milestones: createIndexedDbPlantsGardenMilestoneRepository(deps.db),
    }),
    codeProjects: createClientCodeProjectsRecap(deps.db),
  };
  const device = createIndexedDbMemoriesDeviceStore(deps.db);
  const domainEvents = createDomainEventsQuery(recapDeps);

  const timelineUseCases = createTimelineUseCases({
    souvenirs: deps.stores.souvenirs,
    achievements: deps.stores.achievements,
    domainEvents,
    items: deps.items,
    device,
    subscriptions: [(listener) => deps.items.subscribe(listener), ...(deps.subscriptions ?? [])],
    completedGoals: deps.completedGoals,
    readingDays: deps.readingDays,
    now: deps.now,
  });

  const onThisDayUseCases = createOnThisDayUseCases({
    souvenirs: deps.stores.souvenirs,
    achievements: deps.stores.achievements,
    device,
    now: deps.now,
  });

  return { timelineUseCases, onThisDayUseCases, domainEvents };
}
