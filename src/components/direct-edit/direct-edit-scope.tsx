"use client";

import type { ReactNode } from "react";

import type { FieldEdit, OwnerRef, UndoPlan } from "@/application/direct-edit/types";

export type DirectEditHandle = {
  owner: OwnerRef;
  openField: string | null;
  /** Call it inside the gesture: it renders the field and gives it the focus before returning. */
  open(field: string, options?: { caret?: number; resumed?: string }): void;
  shut(field: string, options?: { focus?: boolean }): void;
  /** Applies, then shows the toast. False when it failed (an alert was shown). */
  save(edit: FieldEdit, message: string): Promise<boolean>;
  /** Applies without a toast: a sheet shows one when it closes, a page number none. */
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
};

/** Stub (T2803), implemented by T2820. */
export function DirectEditScope(_props: {
  owner: OwnerRef;
  onSaved?(): void;
  children: ReactNode;
}): ReactNode {
  throw new Error("not implemented");
}

/** Stub (T2803), implemented by T2820. */
export function useDirectEdit(): DirectEditHandle {
  throw new Error("not implemented");
}
