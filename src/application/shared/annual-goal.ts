import type {
  AnnualGoalRepository,
  AnnualGoalShape,
} from "@/application/ports/annual-goal-repository";
import type { Unsubscribe } from "@/application/ports/item-repository";

/** Above any real year, and short enough to read. */
export const ANNUAL_GOAL_MAX = 9_999;

export const isAnnualTarget = (count: number): boolean =>
  Number.isInteger(count) && count >= 1 && count <= ANNUAL_GOAL_MAX;

/** Neither a whole number, nor one a year can have. */
export class AnnualGoalError extends Error {}

/** A year as its goal is edited (028): `null` without a goal. */
export type AnnualGoalEdit = { targetCount: number | null };

export type AnnualGoalSettingsUseCases<TGoal extends AnnualGoalShape> = {
  getAnnualGoal(year: number): Promise<TGoal | undefined>;
  setAnnualGoal(year: number, targetCount: number): Promise<TGoal>;
  /**
   * The same number writes nothing: `after` is then `before`. `restoring`: « Annuler » puts back
   * the number there was, whatever the limit is today.
   */
  editAnnualGoal(
    year: number,
    change: (current: AnnualGoalEdit) => Partial<AnnualGoalEdit>,
    options?: { restoring?: boolean },
  ): Promise<{ before: AnnualGoalEdit; after: AnnualGoalEdit }>;
  subscribe(listener: () => void): Unsubscribe;
};

export function createAnnualGoalSettings<TGoal extends AnnualGoalShape>({
  repository,
  now,
}: {
  repository: AnnualGoalRepository<TGoal>;
  now: () => number;
}): AnnualGoalSettingsUseCases<TGoal> {
  const goalOf = (year: number, targetCount: number, restoring = false): TGoal => {
    if (!restoring && !isAnnualTarget(targetCount)) throw new AnnualGoalError();
    const stamp = new Date(now()).toISOString();
    return { year, targetCount, fieldsUpdatedAt: { targetCount: stamp } } as unknown as TGoal;
  };

  return {
    getAnnualGoal: (year) => repository.get(year),

    async setAnnualGoal(year, targetCount) {
      const goal = goalOf(year, targetCount);
      await repository.update(year, () => goal);
      return goal;
    },

    async editAnnualGoal(year, change, { restoring = false } = {}) {
      let before: AnnualGoalEdit = { targetCount: null };
      let after = before;
      await repository.update(year, (current) => {
        before = after = { targetCount: current?.targetCount ?? null };
        const { targetCount } = { ...before, ...change(before) };
        if (targetCount === before.targetCount) return current;
        const goal = targetCount === null ? undefined : goalOf(year, targetCount, restoring);
        after = { targetCount };
        return goal;
      });
      return { before, after };
    },

    subscribe: (listener) => repository.subscribe(listener),
  };
}
