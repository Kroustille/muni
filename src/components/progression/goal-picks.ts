import type { GoalFieldEdit } from "@/application/direct-edit/goal-edits";
import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import type { Goal } from "@/domain/goal";

export type GoalPicks = {
  /** Saves at once. Rejects, and writes nothing, when the group isn't complete. */
  pick(edit: GoalFieldEdit): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the goal is as it was. */
  closed(): Promise<void>;
};

/** True when the goal already holds every value the plan would put back. */
const restores = (undo: UndoPlan, goal: Goal): boolean =>
  undo.every(
    (step) =>
      step.kind === "fields" &&
      Object.entries(step.values).every(([field, value]) => goal[field as keyof Goal] === value),
  );

/**
 * What one opening of « Période » or « Comment suivre » changes (028 FR-015): each complete choice
 * is saved at once, and undone with the others. Kept out of React: the sheet closes before it
 * renders again.
 */
export function createGoalPicks(deps: {
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
  /** The goal as this device holds it. */
  stored(): Promise<Goal | undefined>;
  message: string;
}): GoalPicks {
  let undo: UndoPlan = [];
  /** One write at a time, and the toast after the last one. */
  let writes: Promise<unknown> = Promise.resolve();

  const write = async (edit: GoalFieldEdit) => {
    const applied = await deps.apply(edit);
    if (applied !== null) undo = mergeUndo(undo, applied);
  };

  return {
    pick(edit) {
      const done = writes.then(() => write(edit));
      writes = done.catch(() => undefined);
      return done;
    },
    async closed() {
      // A page left with a number typed gives it after its sheet has said it closed.
      await Promise.resolve();
      await writes;
      const all = undo;
      undo = [];
      if (all.length === 0) return;
      const goal = await deps.stored().catch(() => undefined);
      if (goal !== undefined && restores(all, goal)) return;
      deps.show(all, deps.message);
    },
  };
}
