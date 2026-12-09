import type {
  MemoriesDeviceStore,
  MemoriesPrefs,
} from "@/application/ports/memories-device-store";
import type { Unsubscribe } from "@/application/ports/memories-growth-repositories";
import type { MuniDb } from "./db";

const PREFS_KEY = "prefs";
const TIMELINE_FILTER_KEY = "timeline_filter";

function isPrefs(value: unknown): value is MemoriesPrefs {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Record<string, unknown>).onThisDayEnabled === "boolean"
  );
}

/**
 * Device-local 015 state (data-model § Local-only): `memoriesPrefs` holds small documents by
 * name (`prefs`, `timeline_filter`), `onThisDayDismissal` the day Ce jour-là was dismissed.
 */
export function createIndexedDbMemoriesDeviceStore(db: MuniDb): MemoriesDeviceStore {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  return {
    async getPrefs() {
      const value = await db.get("memoriesPrefs", PREFS_KEY);
      return isPrefs(value) ? { onThisDayEnabled: value.onThisDayEnabled } : undefined;
    },

    async setPrefs(prefs) {
      await db.put("memoriesPrefs", { ...prefs }, PREFS_KEY);
      notify();
    },

    async isOnThisDayDismissed(calendarDay) {
      return (await db.get("onThisDayDismissal", calendarDay)) !== undefined;
    },

    async dismissOnThisDay(calendarDay, dismissedAt) {
      const tx = db.transaction("onThisDayDismissal", "readwrite");
      await tx.store.clear();
      await tx.store.put({ calendarDay, dismissedAt });
      await tx.done;
      notify();
    },

    getTimelineFilter: () => db.get("memoriesPrefs", TIMELINE_FILTER_KEY),

    async setTimelineFilter(filter) {
      await db.put("memoriesPrefs", filter, TIMELINE_FILTER_KEY);
      notify();
    },

    subscribe(listener): Unsubscribe {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
