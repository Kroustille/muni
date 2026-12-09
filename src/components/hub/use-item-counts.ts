"use client";

import { useEffect, useState } from "react";
import { getItemUseCases } from "@/composition/client";
import type { ItemType } from "@/domain/item";

/** Live item counts per list type (null until the local store answered). */
export function useItemCounts(): Record<ItemType, number> | null {
  const [counts, setCounts] = useState<Record<ItemType, number> | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        const next = await useCases.counts();
        if (!cancelled) setCounts(next);
      };
      await refresh();
      if (cancelled) return;
      unsubscribe = useCases.subscribe(() => {
        void refresh();
      });
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return counts;
}
