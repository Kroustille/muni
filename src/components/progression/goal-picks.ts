import type { GoalFieldEdit } from "@/application/direct-edit/goal-edits";
import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { createSheetUndo } from "@/components/direct-edit/sheet-undo";
import type { Goal } from "@/domain/goal";

export type GoalPicks = {
  /** Saves at once. Rejects, and writes nothing, when the group isn't complete. */
  pick(edit: GoalFieldEdit): Promise<void>;
  /** The sheet closed: one toast for all of it, none when the goal is as it was. */
  closed(): Promise<void>;
};

/** What one opening of « Période » or « Comment suivre » changes (028 FR-015). */
export function createGoalPicks(deps: {
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
  /** The goal as this device holds it. */
  stored(): Promise<Goal | undefined>;
  message: string;
}): GoalPicks {
  const undo = createSheetUndo(deps);
  /** One write at a time, and the toast after the last one. */
  let writes: Promise<unknown> = Promise.resolve();
  return {
    async pick(edit) {
      const applying = writes.then(() => deps.apply(edit));
      writes = applying.catch(() => undefined);
      undo.add(applying);
      await applying;
    },
    closed: undo.closed,
  };
}
