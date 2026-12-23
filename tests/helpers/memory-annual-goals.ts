import type {
  AnnualGoalRepository,
  AnnualGoalShape,
} from "../../src/application/ports/annual-goal-repository";

/** Year goals in memory: read, changed and written in one step, like the IndexedDB transaction. */
export function memoryAnnualGoals<TGoal extends AnnualGoalShape>(): AnnualGoalRepository<TGoal> {
  const goals = new Map<number, TGoal>();
  const listeners = new Set<() => void>();
  return {
    get: async (year) => goals.get(year),
    list: async () => [...goals.values()],
    async update(year, change) {
      const current = goals.get(year);
      const next = change(current);
      if (next === current) return;
      if (next === undefined) goals.delete(year);
      else goals.set(year, next);
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
