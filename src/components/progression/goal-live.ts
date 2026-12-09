"use client";

import { useEffect, useState } from "react";

import type { GoalUseCases } from "@/application/memories-growth/goal-use-cases";
import { getGoalUseCases } from "@/composition/client";

/**
 * Reads goals from IndexedDB and re-reads whenever progress can move: goals, check-ins,
 * souvenirs, items, plants (local writes and sync pulls alike). `undefined` while loading.
 * Only the latest read lands, so a slow read never overwrites a newer one.
 */
export function useLiveGoals<T>(
  read: (useCases: GoalUseCases) => Promise<T>,
  deps: readonly unknown[],
): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    let unsubscribe: (() => void) | undefined;
    void getGoalUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () => {
        const ticket = ++latest;
        void read(useCases).then((next) => {
          if (!cancelled && ticket === latest) setValue(next);
        });
      };
      unsubscribe = useCases.subscribe(refresh);
      refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // `read` is recreated each render; callers list what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}
