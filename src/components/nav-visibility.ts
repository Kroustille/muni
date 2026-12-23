"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Screens that bring their own primary bar (the goal form, a text being edited) hide the mobile
 * bottom bar while mounted. A counter, so overlapping screens cannot unhide it early.
 */
let hiders = 0;
/** Hiders that also free the bar's room at the end of the page. */
let roomTakers = 0;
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

/** The page still ends above the bar, shown or hidden with its room kept. */
export function useBottomNavRoom(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => roomTakers === 0,
    () => true,
  );
}

/**
 * Hides the bottom bar while `active` and the calling component is mounted. `keepRoom`: only for a
 * moment, while a text is edited (028 D16). The page keeps its length, or it would jump when the
 * owner is at its end.
 */
export function useHideBottomNav(active: boolean, { keepRoom = false } = {}): void {
  useEffect(() => {
    if (!active) return;
    const taken = keepRoom ? 0 : 1;
    hiders += 1;
    roomTakers += taken;
    emit();
    return () => {
      hiders -= 1;
      roomTakers -= taken;
      emit();
    };
  }, [active, keepRoom]);
}
