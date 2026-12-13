"use client";

import { useEffect, useState } from "react";
import type { LibraryOverview } from "@/application/library/library-overview";
import { getItemUseCases } from "@/composition/client";

/** Live Bibliothèque counts per list (null until the local store answered). */
export function useLibraryOverview(): LibraryOverview | null {
  const [overview, setOverview] = useState<LibraryOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        const next = await useCases.libraryOverview();
        if (!cancelled) setOverview(next);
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

  return overview;
}
