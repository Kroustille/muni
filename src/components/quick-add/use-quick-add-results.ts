"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { QuickAddLibrary, QuickAddUseCases } from "@/application/quick-add/quick-add";
import {
  buildLibraryIndex,
  catalogKindsFor,
  localMatches,
  manualKindsFor,
  QUICK_ADD_CATALOG_DEBOUNCE_MS,
  trimQuery,
  type CatalogKind,
  type CatalogSearchResult,
  type LibraryIndex,
  type LocalMatch,
  type ManualKind,
  type QuickAddChip,
} from "@/application/quick-add/quick-add-query";
import { normalizeText } from "@/domain/text";

export type CatalogState =
  /** No catalog for this query/chip (too short, chip without catalog). */
  | { status: "idle" }
  | { status: "offline" }
  /** Searching; `previous` keeps the last results while the query is refined. */
  | { status: "loading"; previous: CatalogSearchResult | null }
  | { status: "ready"; result: CatalogSearchResult };

export type QuickAddResults = {
  library: QuickAddLibrary | null;
  index: LibraryIndex;
  local: LocalMatch[];
  kinds: CatalogKind[];
  catalog: CatalogState;
  manual: ManualKind[];
};

const EMPTY_LIBRARY: QuickAddLibrary = { items: [], souvenirs: [] };

/** True when `next` refines `previous` (or the reverse), so old hits may stay on screen. */
function isRefinement(previous: string, next: string): boolean {
  const a = normalizeText(previous);
  const b = normalizeText(next);
  return a.startsWith(b) || b.startsWith(a);
}

/**
 * Results for the quick-add field: local matches at once, catalog groups after a 350 ms pause
 * (stale responses discarded by the application's CatalogSearch), manual rows always.
 */
export function useQuickAddResults({
  useCases,
  query,
  chip,
  online,
}: {
  useCases: QuickAddUseCases | null;
  query: string;
  chip: QuickAddChip;
  online: boolean;
}): QuickAddResults {
  const [library, setLibrary] = useState<QuickAddLibrary | null>(null);
  const [catalog, setCatalog] = useState<CatalogState>({ status: "idle" });
  const lastResult = useRef<CatalogSearchResult | null>(null);
  const search = useMemo(() => useCases?.createCatalogSearch() ?? null, [useCases]);

  useEffect(() => {
    if (useCases === null) return;
    let cancelled = false;
    const refresh = () => {
      void useCases.loadLibrary().then((next) => {
        if (!cancelled) setLibrary(next);
      });
    };
    refresh();
    const unsubscribe = useCases.subscribeLibrary(refresh);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [useCases]);

  const trimmed = trimQuery(query);
  const kinds = useMemo(() => catalogKindsFor(trimmed, chip), [trimmed, chip]);
  const kindsKey = kinds.join(",");

  useEffect(() => {
    if (search === null) return;
    if (kindsKey === "") {
      search.cancel();
      setCatalog({ status: "idle" });
      return;
    }
    if (!online) {
      search.cancel();
      setCatalog({ status: "offline" });
      return;
    }
    const previous = lastResult.current;
    const keep =
      previous !== null && previous.chip === chip && isRefinement(previous.query, trimmed)
        ? previous
        : null;
    setCatalog({ status: "loading", previous: keep });
    const timer = window.setTimeout(() => {
      void search.run(trimmed, chip).then((result) => {
        if (result === null) return;
        lastResult.current = result;
        setCatalog({ status: "ready", result });
      });
    }, QUICK_ADD_CATALOG_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, trimmed, chip, kindsKey, online]);

  useEffect(() => () => search?.cancel(), [search]);

  const current = library ?? EMPTY_LIBRARY;
  const index = useMemo(() => buildLibraryIndex(current.items), [current.items]);
  const local = useMemo(() => localMatches(trimmed, chip, current), [trimmed, chip, current]);
  // The raw value: the idea rows measure the text that will be saved (021 FR-005).
  const manual = useMemo(
    () => manualKindsFor(query, chip, { souvenirs: useCases?.souvenirsEnabled ?? false }),
    [query, chip, useCases],
  );

  return { library, index, local, kinds, catalog, manual };
}
