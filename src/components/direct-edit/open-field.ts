import { useSyncExternalStore } from "react";

import type { LeaveOutcome } from "@/application/direct-edit/text-session";
import type { FieldRef } from "@/application/direct-edit/types";
import type { UndoableChange } from "@/application/ports/undo-handoff";

/**
 * The one text being edited in the whole app (028 D10): a page and its split panel, the citations
 * of a book, sign-out and the background all ask the same question.
 */
export type OpenField = {
  ref: FieldRef;
  /** Saves and folds. A second call returns the first one's result. */
  leave(): Promise<LeaveOutcome>;
  /** Saves without closing. */
  checkpoint(): Promise<void>;
  /** Its words can't be saved as they are (too long): no other field opens meanwhile. */
  stuck?(): boolean;
  /**
   * What leaving would say, for a page going before its save has ended or its toast has shown:
   * the next page offers « Annuler » in its place.
   */
  ifGone?(): UndoableChange | null;
};

let current: OpenField | null = null;
const listeners = new Set<() => void>();

export function setOpenField(field: OpenField | null): void {
  if (field === current) return;
  current = field;
  for (const listener of [...listeners]) listener();
}

export function getOpenField(): OpenField | null {
  return current;
}

/** Never rejects: what couldn't be saved stays on the device, and the page says so. */
export async function leaveOpenField(): Promise<void> {
  await current?.leave().catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAnyFieldOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => current !== null,
    () => false,
  );
}
