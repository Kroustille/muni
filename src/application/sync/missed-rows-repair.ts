import type { MetaKey } from "@/application/ports/item-repository";
import type { PullCursorReset } from "@/application/ports/pull-cursor-reset";

/**
 * Until 2026-12-22 a pull could move a device's cursor past rows another device was still
 * committing (`src/application/server/pull-cursor.ts` holds the fix): that device never received
 * them, and its stored cursor stays past them. These are the groups that stored one. Cookbooks,
 * quotes and plants had none, and read everything again by themselves.
 */
export const REPAIRED_CURSORS = [
  "pullCursor",
  "fitnessPullCursor",
  "musicPracticePullCursor",
  "memoriesGrowthPullCursor",
  "codeProjectsPullCursor",
  "peoplePlacesPullCursor",
  "readingDaysPullCursor",
] as const satisfies readonly MetaKey[];

export type MissedRowsRepair = {
  /**
   * Awaited at the start of every sync run, before any group reads its cursor. Once per device it
   * forgets the cursors above, so that run receives every row again: the missing ones land, the
   * others merge as in any pull. Each group stores its cursor page by page, so an interrupted run
   * goes on from there. Never rejects: the sync goes on, and the next run tries again.
   */
  beforeSync(): Promise<void>;
};

export function createMissedRowsRepair(cursors: PullCursorReset): MissedRowsRepair {
  let done = false;
  return {
    async beforeSync() {
      if (done) return;
      try {
        await cursors.resetOnce("missedRowsRepair", REPAIRED_CURSORS);
        done = true;
      } catch {
        // Nothing was written.
      }
    },
  };
}
