"use client";

import { useCallback, useEffect, useState } from "react";

import {
  getCompositionSessionUseCases,
  getMusicCompositionUseCases,
  subscribeSyncStatus,
} from "@/composition/client";
import type { MusicComposition } from "@/domain/music-composition";
import { compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  liveSessionViews,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";

export type CompositionData = {
  ready: boolean;
  /** Europe/Paris day (022 R6). */
  today: string;
  /** Every stored composition, deleted ones included. */
  compositions: MusicComposition[];
  /** Every stored session, deleted ones included. */
  storedSessions: CompositionSession[];
  /** Live sessions of live compositions, old notes included (what every screen reads). */
  sessions: CompositionSessionView[];
  refresh: () => Promise<void>;
};

/**
 * Compositions and their sessions from IndexedDB, refreshed after local writes, after a sync and
 * when the page becomes visible again.
 */
export function useCompositionData(): CompositionData {
  const [data, setData] = useState<Omit<CompositionData, "refresh">>({
    ready: false,
    today: "",
    compositions: [],
    storedSessions: [],
    sessions: [],
  });

  const refresh = useCallback(async () => {
    const [compositionsUc, sessionsUc] = await Promise.all([
      getMusicCompositionUseCases(),
      getCompositionSessionUseCases(),
    ]);
    const [compositions, storedSessions] = await Promise.all([
      compositionsUc.listAllCompositions(),
      sessionsUc.listAllSessions(),
    ]);
    const sessions = await liveSessionViews(compositions, storedSessions);
    setData({
      ready: true,
      today: compositionDayKey(Date.now()),
      compositions,
      storedSessions,
      sessions,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const stops: (() => void)[] = [];
    let previousSync: string | undefined;
    const run = () => {
      if (!cancelled) void refresh();
    };
    void Promise.all([getMusicCompositionUseCases(), getCompositionSessionUseCases()]).then(
      ([compositionsUc, sessionsUc]) => {
        if (cancelled) return;
        stops.push(compositionsUc.subscribe(run));
        stops.push(sessionsUc.subscribe(run));
        run();
      },
    );
    void subscribeSyncStatus((state) => {
      if (previousSync !== undefined && previousSync !== "idle" && state === "idle") run();
      previousSync = state;
    }).then((stop) => {
      if (cancelled) stop();
      else stops.push(stop);
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      for (const stop of stops) stop();
    };
  }, [refresh]);

  return { ...data, refresh };
}
