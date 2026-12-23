import type { z } from "zod";

import type { MetaKey } from "@/application/ports/item-repository";
import type {
  AnnualGoalRepository,
  AnnualGoalShape,
} from "@/application/ports/annual-goal-repository";
import type { MuniDb } from "./db";

type GoalStorageKey = Extract<MetaKey, "readingGoals" | "watchGoals">;

const channels = new WeakMap<MuniDb, Map<GoalStorageKey, Set<() => void>>>();

/** The listeners of one kind of goals: every repository of one connection shares them. */
function listenersOf(db: MuniDb, key: GoalStorageKey): Set<() => void> {
  const channel = channels.get(db) ?? new Map<GoalStorageKey, Set<() => void>>();
  channels.set(db, channel);
  const listeners = channel.get(key) ?? new Set();
  channel.set(key, listeners);
  return listeners;
}

/** All the years in one `meta` value, so a year is written in the transaction that read them. */
export function createIndexedDbAnnualGoalRepository<TGoal extends AnnualGoalShape>(
  db: MuniDb,
  storageKey: GoalStorageKey,
  schema: z.ZodType<TGoal>,
): AnnualGoalRepository<TGoal> {
  const listeners = listenersOf(db, storageKey);

  function parseGoals(raw: unknown): TGoal[] {
    if (!Array.isArray(raw)) return [];
    const goals: TGoal[] = [];
    for (const entry of raw) {
      const parsed = schema.safeParse(entry);
      if (parsed.success) goals.push(parsed.data);
    }
    return goals;
  }

  const readAll = async (): Promise<TGoal[]> => parseGoals(await db.get("meta", storageKey));

  return {
    get: async (year) => (await readAll()).find((goal) => goal.year === year),
    list: readAll,

    async update(year, change) {
      const tx = db.transaction("meta", "readwrite");
      const goals = parseGoals(await tx.store.get(storageKey));
      const current = goals.find((goal) => goal.year === year);
      const next = change(current);
      if (next !== current) {
        const others = goals.filter((goal) => goal.year !== year);
        await tx.store.put(next === undefined ? others : [...others, next], storageKey);
      }
      await tx.done;
      if (next !== current) for (const listener of [...listeners]) listener();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
