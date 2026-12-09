import type { Unsubscribe } from "@/application/ports/memories-growth-repositories";

/** Device preferences for resurfacing (015 R8): local to this device, never synced. */
export type MemoriesPrefs = { onThisDayEnabled: boolean };

/**
 * Local-only (IndexedDB) state of the 015 resurfacing features: the « Ce jour-là » dismissal
 * per calendar day, the device preferences and the remembered Fil de vie filter.
 */
export interface MemoriesDeviceStore {
  /** `undefined` until something was saved on this device. */
  getPrefs(): Promise<MemoriesPrefs | undefined>;
  setPrefs(prefs: MemoriesPrefs): Promise<void>;
  isOnThisDayDismissed(calendarDay: string): Promise<boolean>;
  /** Records the dismissal for `calendarDay`; older days are forgotten (they no longer matter). */
  dismissOnThisDay(calendarDay: string, dismissedAt: string): Promise<void>;
  /** Raw stored filter (validated by the timeline use case); `undefined` when none. */
  getTimelineFilter(): Promise<unknown>;
  setTimelineFilter(filter: unknown): Promise<void>;
  /** Called after every write through this store. */
  subscribe(listener: () => void): Unsubscribe;
}
