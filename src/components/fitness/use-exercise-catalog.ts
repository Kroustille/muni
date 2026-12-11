"use client";

import { useEffect, useMemo, useState } from "react";
import { getFitnessExerciseCatalogUseCases } from "@/composition/client";
import type { ExerciseCatalogEntry } from "@/domain/fitness/catalog";

let cached: Promise<ExerciseCatalogEntry[]> | null = null;

/**
 * The exercise catalog from the device's store (019 A15): no network request once seeded. An
 * empty result (offline before the first seed) is not kept, so the next screen tries again.
 */
export function loadExerciseCatalog(): Promise<ExerciseCatalogEntry[]> {
  cached ??= getFitnessExerciseCatalogUseCases()
    .then((useCases) => useCases.listExercises())
    .then((entries) => {
      if (entries.length === 0) cached = null;
      return entries;
    })
    .catch(() => {
      cached = null;
      return [];
    });
  return cached;
}

/** Every exercise of the catalog, empty until the store has been read. */
export function useExerciseCatalog(): ExerciseCatalogEntry[] {
  const [entries, setEntries] = useState<ExerciseCatalogEntry[]>([]);
  useEffect(() => {
    let live = true;
    void loadExerciseCatalog().then((list) => {
      if (live) setEntries(list);
    });
    return () => {
      live = false;
    };
  }, []);
  return entries;
}

export function useExerciseCatalogMap(): Map<string, ExerciseCatalogEntry> {
  const entries = useExerciseCatalog();
  return useMemo(() => new Map(entries.map((entry) => [entry.id, entry])), [entries]);
}

export function exerciseNameFromCatalog(
  catalogById: Map<string, ExerciseCatalogEntry>,
  exerciseId: string,
  fallback?: string,
): string {
  return catalogById.get(exerciseId)?.nameFr ?? fallback ?? exerciseId;
}
