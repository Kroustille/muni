"use client";

import { useEffect, useRef, useState } from "react";

import type { TodaySnapshot } from "@/application/today/today-use-cases";
import { getTodayUseCases, subscribeToday } from "@/composition/client-today";

/** Bursts of writes (a sync pull) are read once, a moment after the last one. */
const RELOAD_DELAY_MS = 150;

/**
 * Aujourd'hui's blocks from local data: read on mount, again when items or souvenirs change,
 * and when the calendar day (`dateKey`, from the clock) is no longer the one read. Null until
 * the first read lands.
 */
export function useToday(dateKey: string | null): TodaySnapshot | null {
  const [snapshot, setSnapshot] = useState<TodaySnapshot | null>(null);
  const reload = useRef<() => void>(() => undefined);

  useEffect(() => {
    let cancelled = false;
    let running = false;
    let pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;

    const load = async (): Promise<void> => {
      if (running) {
        pending = true;
        return;
      }
      running = true;
      try {
        const next = await (await getTodayUseCases()).load();
        if (!cancelled) setSnapshot(next);
      } catch (error) {
        // Keep the blocks already shown; the next change or visit reads again.
        console.error("Aujourd'hui: local read failed", error);
      } finally {
        running = false;
        if (pending && !cancelled) {
          pending = false;
          void load();
        }
      }
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), RELOAD_DELAY_MS);
    };
    reload.current = schedule;

    void load();
    void subscribeToday(schedule).then((stop) => {
      if (cancelled) stop();
      else unsubscribe = stop;
    });

    return () => {
      cancelled = true;
      reload.current = () => undefined;
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, []);

  // A new day (the app left open overnight): new week, new quote, new ideas.
  const loadedDay = snapshot?.greeting.dateKey ?? null;
  useEffect(() => {
    if (dateKey !== null && loadedDay !== null && dateKey !== loadedDay) reload.current();
  }, [dateKey, loadedDay]);

  return snapshot;
}
