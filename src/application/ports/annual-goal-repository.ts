import type { Unsubscribe } from "./item-repository";

export type AnnualGoalShape = {
  year: number;
  targetCount: number;
  fieldsUpdatedAt: Record<string, string>;
};

/** The year goals of one kind on this device: they are not synced. */
export interface AnnualGoalRepository<TGoal extends AnnualGoalShape> {
  get(year: number): Promise<TGoal | undefined>;
  list(): Promise<TGoal[]>;
  /**
   * Computes the year's goal from the stored one and writes it, in one transaction: `undefined`
   * leaves the year without a goal, the same object writes nothing. `change` is pure.
   */
  update(year: number, change: (current: TGoal | undefined) => TGoal | undefined): Promise<void>;
  subscribe(listener: () => void): Unsubscribe;
}
