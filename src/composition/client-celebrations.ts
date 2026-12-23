import { createSessionCelebrationSeenStore } from "../adapters/browser/celebration-seen-store";
import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbReadingGoalRepository } from "../adapters/indexeddb/reading-goal-repository";
import { createIndexedDbWatchGoalRepository } from "../adapters/indexeddb/watch-goal-repository";
import {
  createCelebrationQueue,
  type CelebrationQueue,
} from "../application/celebrations/celebration-queue";
import { createCompositionCelebrations } from "../application/celebrations/composition-celebrations";
import {
  createItemCelebrations,
  type ItemCelebrations,
} from "../application/celebrations/item-celebrations";
import {
  connectGoalCelebrations,
  createCelebrationTriggers,
} from "../application/celebrations/triggers";
import type { ItemUseCases } from "../application/items";
import type { MusicCompositionUseCases } from "../application/music-practice/composition";
import type { GoalProgressEvents } from "../application/ports/celebrations";
import type { ItemRepository } from "../application/ports/item-repository";

let celebrationQueue: CelebrationQueue | undefined;
let itemCelebrations: ItemCelebrations | undefined;

/**
 * The session's celebration queue (016 US8), shared by the triggers and the toast in AppShell.
 * Building it touches no browser API, so it is safe during server rendering.
 */
export function getCelebrationQueue(): CelebrationQueue {
  celebrationQueue ??= createCelebrationQueue({
    seen: createSessionCelebrationSeenStore(),
    clock: {
      now: () => Date.now(),
      setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
      clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
  });
  return celebrationQueue;
}

/**
 * Wraps the item use cases handed to the UI so local single-item status writes celebrate (book
 * read, film watched, series finished), with the year-goal line of 002/003. The sync engine keeps
 * the unwrapped use cases: changes received through sync never celebrate.
 * 015 goals (US3) celebrate through `goalEvents` when a local write reaches a target.
 */
export function wireClientCelebrations(deps: {
  db: MuniDb;
  items: ItemUseCases;
  repository: ItemRepository;
  now: () => number;
  /** 015 goal progress; only `local` events celebrate. */
  goalEvents?: GoalProgressEvents;
}): ItemUseCases {
  const readingGoals = createIndexedDbReadingGoalRepository(deps.db);
  const watchGoals = createIndexedDbWatchGoalRepository(deps.db);
  const triggers = createCelebrationTriggers({
    queue: getCelebrationQueue(),
    yearGoals: {
      targetFor: async (domain, year) =>
        (domain === "book" ? await readingGoals.get(year) : await watchGoals.get(year))
          ?.targetCount ?? null,
      listItems: (type) => deps.repository.query({ type }),
    },
    now: deps.now,
  });
  if (deps.goalEvents) connectGoalCelebrations(deps.goalEvents, triggers);
  itemCelebrations = createItemCelebrations(triggers);
  return itemCelebrations.wrap(deps.items);
}

/** Runs a bulk action (007) without celebrations; once the client context is built. */
export function runWithoutCelebrations<T>(task: () => Promise<T>): Promise<T> {
  return itemCelebrations === undefined ? task() : itemCelebrations.withoutCelebrations(task);
}

/**
 * 022 FR-081: the composition use cases handed to the UI celebrate « Composition terminée » and
 * « Morceau sorti »; a release set ahead on this device is celebrated at the first start-up on
 * its day (FR-007a). The sync engine keeps the unwrapped use cases.
 */
export function wireCompositionCelebrations(deps: {
  compositions: MusicCompositionUseCases;
  repository: ItemRepository;
  now: () => number;
}): MusicCompositionUseCases {
  const celebrations = createCompositionCelebrations({
    queue: getCelebrationQueue(),
    meta: deps.repository.meta,
    now: deps.now,
  });
  void celebrations.appStarted(deps.compositions).catch((error) => {
    console.error("Celebrations: scheduled releases failed", error);
  });
  return celebrations.wrap(deps.compositions);
}
