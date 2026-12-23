import type { UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";

export type SheetUndo = {
  /** A write under way: what it replaced joins the others. Its failure is told elsewhere. */
  add(applying: Promise<UndoPlan | null>): void;
  /** Every write so far has ended. */
  settled(): Promise<void>;
  /** The thing was deleted from the sheet: that toast is the one to show. */
  forget(): void;
  /** The sheet closed: one toast for all of it, none when the thing is as it was. */
  closed(): Promise<void>;
};

/** True when `stored` already holds every value the plan would put back. */
const restores = (undo: UndoPlan, stored: object): boolean =>
  undo.every(
    (step) =>
      step.kind === "fields" &&
      Object.entries(step.values).every(
        ([field, value]) =>
          JSON.stringify((stored as Record<string, unknown>)[field]) === JSON.stringify(value),
      ),
  );

/**
 * What one opening of a sheet changes (028 FR-015): each choice is saved at once, and undone with
 * the others. Kept out of React: the sheet closes before it renders again.
 */
export function createSheetUndo(deps: {
  show(undo: UndoPlan, message: string): void;
  /** The thing as this device holds it. */
  stored(): Promise<object | undefined>;
  message: string;
}): SheetUndo {
  let undo: UndoPlan = [];
  let writes: Promise<unknown> = Promise.resolve();
  const settled = async () => {
    await writes;
  };
  return {
    add(applying) {
      const added = applying.then(
        (plan) => {
          if (plan !== null) undo = mergeUndo(undo, plan);
        },
        () => undefined,
      );
      writes = Promise.all([writes, added]);
    },
    settled,
    forget() {
      undo = [];
    },
    async closed() {
      // A page left with a number typed gives it after its sheet has said it closed.
      await Promise.resolve();
      await settled();
      const all = undo;
      undo = [];
      if (all.length === 0) return;
      const stored = await deps.stored().catch(() => undefined);
      if (stored !== undefined && restores(all, stored)) return;
      deps.show(all, deps.message);
    },
  };
}
