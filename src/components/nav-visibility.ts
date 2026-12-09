"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Screens that bring their own primary bar (item edit mode, 016 ui-routes) hide the mobile
 * bottom bar while mounted. A counter, so overlapping screens cannot unhide it early.
 */
let hiders = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const snapshot = (): boolean => hiders > 0;

export function useBottomNavHidden(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/** Hides the bottom bar while `active` and the calling component is mounted. */
export function useHideBottomNav(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    hiders += 1;
    emit();
    return () => {
      hiders -= 1;
      emit();
    };
  }, [active]);
}
