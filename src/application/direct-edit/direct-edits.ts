import type { AppliedEdit, FieldEdit, FieldRef, OwnerRef, UndoPlan } from "./types";

export type DirectEdits = {
  /** Null when nothing changed: nothing was written. */
  apply(edit: FieldEdit): Promise<AppliedEdit | null>;
  remove(owner: OwnerRef): Promise<UndoPlan>;
  undo(plan: UndoPlan): Promise<void>;
  textOf(ref: FieldRef): Promise<{ state: "live" | "deleted"; text: string } | null>;
};

/**
 * A whole sheet, undone at once: the first value of each field wins.
 * Stub (T2803), implemented by T2811.
 */
export function mergeUndo(_first: UndoPlan, _next: UndoPlan): UndoPlan {
  throw new Error("not implemented");
}
