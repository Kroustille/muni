"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type {
  TimelineFilter,
  TimelineMonth,
  TimelineMonthKey,
  TimelineUseCases,
} from "@/application/memories-growth/timeline";
import { getTimelineUseCases } from "@/composition/client";

/** Several notifications arrive together during a sync pull: refresh once. */
const REFRESH_DEBOUNCE_MS = 120;

export type TimelineState = {
  /** Loaded months, newest first; `undefined` until the first one is read. */
  months: TimelineMonth[] | undefined;
  /** The month the next page would load, or null at the start of the history. */
  next: TimelineMonthKey | null;
  loadingMore: boolean;
  loadMore(): void;
};

const sameKey = (a: TimelineMonthKey, b: TimelineMonthKey): boolean =>
  a.year === b.year && a.month === b.month;

/**
 * The Fil de vie pages: starts at `anchor`, loads earlier months on demand (skipping empty
 * ones), and re-reads every loaded month when a source changes (local write or sync pull).
 * `filter` null means « not known yet » (the remembered filter is still loading).
 */
export function useTimeline(
  anchor: TimelineMonthKey,
  filter: TimelineFilter | null,
): TimelineState {
  const [months, setMonths] = useState<TimelineMonth[] | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const monthsRef = useRef<TimelineMonth[] | undefined>(undefined);
  const busy = useRef(false);

  const commit = useCallback((next: TimelineMonth[]) => {
    monthsRef.current = next;
    setMonths(next);
  }, []);

  useEffect(() => {
    if (filter === null) return;
    const current = (generation.current += 1);
    let useCases: TimelineUseCases | undefined;
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    monthsRef.current = undefined;
    setMonths(undefined);

    const read = (key: TimelineMonthKey) =>
      useCases!.listTimelineMonth({ year: key.year, month: key.month, filter });

    const refresh = () => {
      const keys = (monthsRef.current ?? []).map(({ year, month }) => ({ year, month }));
      if (keys.length === 0) return;
      void Promise.all(keys.map(read)).then((next) => {
        if (generation.current === current) commit(next);
      });
    };

    void getTimelineUseCases().then((loaded) => {
      if (generation.current !== current) return;
      useCases = loaded;
      unsubscribe = loaded.subscribe(() => {
        clearTimeout(timer);
        timer = setTimeout(refresh, REFRESH_DEBOUNCE_MS);
      });
      void read(anchor).then((first) => {
        if (generation.current === current) commit([first]);
      });
    });

    return () => {
      generation.current += 1;
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, [anchor, filter, commit]);

  const last = months?.at(-1);
  const next = last?.earlierMonth ?? null;

  const loadMore = useCallback(() => {
    const loaded = monthsRef.current;
    const target = loaded?.at(-1)?.earlierMonth;
    if (!loaded || !target || filter === null || busy.current) return;
    if (loaded.some((month) => sameKey(month, target))) return;
    busy.current = true;
    setLoadingMore(true);
    const current = generation.current;
    void getTimelineUseCases()
      .then((useCases) =>
        useCases.listTimelineMonth({ year: target.year, month: target.month, filter }),
      )
      .then((month) => {
        if (generation.current === current && monthsRef.current) {
          commit([...monthsRef.current, month]);
        }
      })
      .finally(() => {
        busy.current = false;
        setLoadingMore(false);
      });
  }, [filter, commit]);

  return { months, next, loadingMore, loadMore };
}
