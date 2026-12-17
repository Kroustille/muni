"use client";

import { useEffect, useState } from "react";
import type { LibraryOverview } from "@/application/library/library-overview";
import {
  getCodeProjectUseCases,
  getItemUseCases,
  getProjectIdeaUseCases,
} from "@/composition/client";

/** Live Bibliothèque counts per list (null until the local store answered). */
export function useLibraryOverview(): LibraryOverview | null {
  const [overview, setOverview] = useState<LibraryOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    let unsubscribeProjects: (() => void) | undefined;

    void getItemUseCases().then(async (useCases) => {
      const refresh = async () => {
        // 024 FR-010: « Idées » counts the free ideas its list shows.
        const liveProjectIds = await (await getProjectIdeaUseCases()).liveProjectIds();
        const next = await useCases.libraryOverview({ liveProjectIds });
        if (!cancelled) setOverview(next);
      };
      await refresh();
      if (cancelled) return;
      unsubscribe = useCases.subscribe(() => {
        void refresh();
      });
      const projects = await getCodeProjectUseCases();
      if (cancelled) return;
      unsubscribeProjects = projects.subscribe(() => void refresh());
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
      unsubscribeProjects?.();
    };
  }, []);

  return overview;
}
