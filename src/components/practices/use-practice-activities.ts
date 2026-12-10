"use client";

import { useEffect, useState } from "react";
import type { PracticeActivity } from "@/application/practices/practice-activity";
import { localCalendarDate } from "@/application/fitness/today";
import type { PracticeEntry } from "@/components/nav-config";
import { getClientContext, subscribeSyncStatus } from "@/composition/client";

export type PracticeActivities = {
  /** Local calendar day the lines were read on. */
  today: string;
  /** One per entry, in order; null until the device store answered. */
  activities: readonly (PracticeActivity | null)[];
};

const NONE: PracticeActivity = { kind: "none" };

/**
 * The entries' last-activity facts, read from IndexedDB (offline), then again whenever a sync
 * run ends (another device may have logged a session). A failing read only drops its own line.
 */
export function usePracticeActivities(entries: readonly PracticeEntry[]): PracticeActivities {
  const [state, setState] = useState<PracticeActivities>(() => ({
    today: "",
    activities: entries.map(() => null),
  }));

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    let previous: string | undefined;

    const refresh = async () => {
      const context = await getClientContext();
      const today = localCalendarDate();
      const activities = await Promise.all(
        entries.map((entry) => entry.activity.read(context, today).catch(() => NONE)),
      );
      if (!cancelled) setState({ today, activities });
    };

    void refresh();
    void subscribeSyncStatus((sync) => {
      if (previous !== undefined && previous !== "idle" && sync === "idle") void refresh();
      previous = sync;
    }).then((stop) => {
      if (cancelled) stop();
      else unsubscribe = stop;
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [entries]);

  return state;
}
