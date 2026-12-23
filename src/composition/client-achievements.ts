import {
  createAchievementTriggers,
  markShownAchievementCelebrations,
  type AchievementTriggers,
} from "../application/memories-growth/achievement-triggers";
import {
  createAchievementUseCases,
  type AchievementUseCases,
} from "../application/memories-growth/achievement-use-cases";
import type { DomainEventsQuery } from "../application/memories-growth/domain-events";
import {
  evaluateAchievements,
  type EvaluateAchievementsDeps,
} from "../application/memories-growth/evaluate-achievements";
import type { SouvenirLinkTargets } from "../application/memories-growth/souvenir-links";
import { souvenirCalendarDay } from "../application/memories-growth/souvenir-use-cases";
import type { CompletedGoal } from "../application/memories-growth/timeline";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository } from "../application/ports/item-repository";
import type { MemoriesGrowthLocalStores } from "../application/ports/memories-growth-repositories";
import { achievementTitle } from "./achievement-titles";
import { getCelebrationQueue } from "./client-celebrations";
import { wrapUseCasesAfterLocalWrite } from "./sync-run";

export type ClientAchievementsBundle = {
  /** Réalisations tab, detail and manual form (015 US5); every write schedules a sync. */
  achievementUseCases: AchievementUseCases;
  /** When the réalisations are evaluated: app start, local writes, sync pulls (T1562). */
  triggers: AchievementTriggers;
};

const ACHIEVEMENT_WRITES = [
  "createManualAchievement",
  "updateManualAchievement",
  "editManualAchievement",
  "deleteAchievement",
  "restoreAchievement",
  "markCelebrated",
] as const satisfies readonly (keyof AchievementUseCases)[];

/**
 * Réalisations over local data only (015 US5). The evaluator counts the same récap domain
 * events as Fil de vie and Récap; what this device newly earns joins the global celebration
 * queue (016 US8), and a réalisation's `celebratedAt` is set as soon as its toast shows.
 */
export function wireClientAchievements(deps: {
  stores: MemoriesGrowthLocalStores;
  domainEvents: DomainEventsQuery;
  items: ItemRepository;
  idGenerator: IdGenerator;
  now: () => number;
  linkTargets: Pick<SouvenirLinkTargets, "getItem">;
  /** Schedules a background sync without re-evaluating (réalisation writes cross no threshold). */
  scheduleSync: () => void;
  /** Goals completed in a range (015 US3 Objectifs); until wired, goal réalisations stay unearned. */
  completedGoals?: (range: { startDate: string; endDate: string }) => Promise<CompletedGoal[]>;
  /** Projets de code (020 FR-028): « Premier projet de code noté ». */
  codeProjects?: EvaluateAchievementsDeps["codeProjects"];
  /** 022: « Premier morceau sorti ». */
  compositions?: EvaluateAchievementsDeps["compositions"];
}): ClientAchievementsBundle {
  const achievementUseCases = wrapUseCasesAfterLocalWrite(
    createAchievementUseCases({
      achievements: deps.stores.achievements,
      meta: deps.items.meta,
      idGenerator: deps.idGenerator,
      now: deps.now,
      linkTargets: deps.linkTargets,
    }),
    ACHIEVEMENT_WRITES,
    deps.scheduleSync,
  );

  const queue = getCelebrationQueue();
  const triggers = createAchievementTriggers({
    evaluate: async (superseded) => {
      const created = await evaluateAchievements({
        achievements: deps.stores.achievements,
        domainEvents: deps.domainEvents,
        items: deps.items,
        souvenirs: deps.stores.souvenirs,
        completedGoals: deps.completedGoals,
        codeProjects: deps.codeProjects,
        compositions: deps.compositions,
        formatTitle: achievementTitle,
        now: deps.now,
        superseded,
      });
      if (created.length > 0) deps.scheduleSync();
      return created;
    },
    queue,
    today: () => souvenirCalendarDay(deps.now()),
    timers: {
      setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
      clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
  });
  markShownAchievementCelebrations(queue, (id) => achievementUseCases.markCelebrated(id));

  return { achievementUseCases, triggers };
}
