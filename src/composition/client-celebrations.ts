import { createSessionCelebrationSeenStore } from "../adapters/browser/celebration-seen-store";
import { createIndexedDbReadingGoalRepository } from "../adapters/indexeddb/reading-goal-repository";
import { createIndexedDbWatchGoalRepository } from "../adapters/indexeddb/watch-goal-repository";
import {
  createCelebrationQueue,
  type CelebrationQueue,
} from "../application/celebrations/celebration-queue";
import {
  createItemCelebrations,
  type ItemCelebrations,
} from "../application/celebrations/item-celebrations";
import { createCelebrationTriggers } from "../application/celebrations/triggers";
import type { ItemUseCases } from "../application/items";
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
 * 015 goal progress (US3) is not built yet: `connectGoalCelebrations` stays unwired.
 */
export function wireClientCelebrations(deps: {
  items: ItemUseCases;
  repository: ItemRepository;
  now: () => number;
}): ItemUseCases {
  const readingGoals = createIndexedDbReadingGoalRepository(deps.repository.meta);
  const watchGoals = createIndexedDbWatchGoalRepository(deps.repository.meta);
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
  itemCelebrations = createItemCelebrations(triggers);
  return itemCelebrations.wrap(deps.items);
}

/** Runs a bulk action (007) without celebrations; once the client context is built. */
export function runWithoutCelebrations<T>(task: () => Promise<T>): Promise<T> {
  return itemCelebrations === undefined ? task() : itemCelebrations.withoutCelebrations(task);
}
