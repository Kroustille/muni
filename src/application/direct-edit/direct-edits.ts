import type { AppliedEdit, FieldEdit, FieldRef, OwnerRef, UndoPlan } from "./types";

export type DirectEdits = {
  /** Null when nothing changed: nothing was written. */
  apply(edit: FieldEdit): Promise<AppliedEdit | null>;
  remove(owner: OwnerRef): Promise<UndoPlan>;
  undo(plan: UndoPlan): Promise<void>;
  textOf(ref: FieldRef): Promise<{ state: "live" | "deleted"; text: string } | null>;
};

export { mergeUndo } from "./undo-plan";
