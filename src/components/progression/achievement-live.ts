"use client";

import { useEffect, useState } from "react";

import type { AchievementUseCases } from "@/application/memories-growth/achievement-use-cases";
import { getAchievementUseCases } from "@/composition/client";

/**
 * Reads réalisations from IndexedDB and re-reads on every change: a manual edit, a new one
 * earned by the evaluator, a sync pull. `undefined` while loading.
 */
export function useLiveAchievements<T>(
  read: (useCases: AchievementUseCases) => Promise<T>,
  deps: readonly unknown[],
): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getAchievementUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () =>
        void read(useCases).then((next) => {
          if (!cancelled) setValue(next);
        });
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
