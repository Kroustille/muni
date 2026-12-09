import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbFitnessWorkoutRepository } from "../adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbMusicPracticeCompositionRepository } from "../adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeDjSetRepository } from "../adapters/indexeddb/music-practice-dj-set-repository";
import { createIndexedDbMusicPracticeLogRepository } from "../adapters/indexeddb/music-practice-log-repository";
import { createIndexedDbPlantsGardenCareEventRepository } from "../adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "../adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "../adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "../adapters/indexeddb/plants-garden-plant-repository";
import { createIndexedDbReadingGoalRepository } from "../adapters/indexeddb/reading-goal-repository";
import { createIndexedDbWatchGoalRepository } from "../adapters/indexeddb/watch-goal-repository";
import { createDomainEventsQuery } from "../application/memories-growth/domain-events";
import {
  createGoalReachedEvents,
  type GoalReachedEvents,
} from "../application/memories-growth/goal-reached-events";
import {
  createGoalUseCases,
  type GoalUseCases,
} from "../application/memories-growth/goal-use-cases";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository, Unsubscribe } from "../application/ports/item-repository";
import type { MemoriesGrowthLocalStores } from "../application/ports/memories-growth-repositories";
import type { MusicPracticeRecapRepository } from "../application/ports/music-practice-recap-repository";
import { createPlantsRecapRepository } from "../application/plants-garden/plants-recap-query";
import type { RecapDeps } from "../application/recap/contributor-types";

export type ClientGoalsBundle = {
  /** Objectifs (015 US3); every write schedules a background sync. */
  goalUseCases: GoalUseCases;
  /** Goal-reached events for the celebrations; call `localWriteHappened` after local writes. */
  goalReachedEvents: GoalReachedEvents;
};

const GOAL_WRITES = [
  "createGoal",
  "updateGoal",
  "archiveGoal",
  "reactivateGoal",
  "deleteGoal",
  "restoreGoal",
  "addCheckin",
  "deleteCheckin",
  "restoreCheckin",
  "saveReflection",
  "dismissReflectionPrompt",
] as const satisfies readonly (keyof GoalUseCases)[];

/** Calls `onLocalWrite` after each successful write, so sync runs in the background. */
function afterWrites(useCases: GoalUseCases, onLocalWrite: () => void): GoalUseCases {
  const wrapped: GoalUseCases = { ...useCases };
  for (const key of GOAL_WRITES) {
    const write = useCases[key] as (...args: unknown[]) => Promise<unknown>;
    (wrapped as Record<string, unknown>)[key] = async (...args: unknown[]) => {
      const result = await write(...args);
      onLocalWrite();
      return result;
    };
  }
  return wrapped;
}

/**
 * Practice logs, finished compositions and performed sets read from IndexedDB, so « Pratique
 * musicale » goals move (the domain rows carry every field the récap rows need).
 */
export function createClientMusicPracticeRecap(db: MuniDb): MusicPracticeRecapRepository {
  const compositions = createIndexedDbMusicPracticeCompositionRepository(db);
  const djSets = createIndexedDbMusicPracticeDjSetRepository(db);
  const logs = createIndexedDbMusicPracticeLogRepository(db);
  return {
    listCompositions: () => compositions.list(),
    listDjSets: () => djSets.list(),
    listPracticeLogs: () => logs.list(),
  };
}

/**
 * Objectifs over local data only: progress reads the same domain events as Récap and Fil de vie
 * (récap contributors), the souvenirs and the check-ins, plus the 002/003 year goals.
 */
export function wireClientGoals(deps: {
  db: MuniDb;
  /** The item repository writes go through, so its notifications refresh progress. */
  items: ItemRepository;
  stores: MemoriesGrowthLocalStores;
  idGenerator: IdGenerator;
  now: () => number;
  onLocalWrite: () => void;
  /** Further change notifications (plants…) that move progress. */
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
}): ClientGoalsBundle {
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
  };
  const readingGoals = createIndexedDbReadingGoalRepository(deps.items.meta);
  const watchGoals = createIndexedDbWatchGoalRepository(deps.items.meta);

  const goalUseCases = createGoalUseCases({
    goals: deps.stores.goals,
    checkins: deps.stores.goalCheckins,
    souvenirs: deps.stores.souvenirs,
    domainEvents: createDomainEventsQuery(recapDeps),
    annualGoals: {
      listReadingGoals: () => readingGoals.list(),
      listWatchGoals: () => watchGoals.list(),
    },
    meta: deps.items.meta,
    idGenerator: deps.idGenerator,
    now: deps.now,
    subscriptions: [(listener) => deps.items.subscribe(listener), ...(deps.subscriptions ?? [])],
  });

  const goalReachedEvents = createGoalReachedEvents({
    listActiveProgress: () => goalUseCases.listActiveProgress(),
    subscribe: (listener) => goalUseCases.subscribe(listener),
  });

  return { goalUseCases: afterWrites(goalUseCases, deps.onLocalWrite), goalReachedEvents };
}
