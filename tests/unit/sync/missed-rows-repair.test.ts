import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbPullCursorReset } from "@/adapters/indexeddb/pull-cursor-reset";
import type { MetaKey } from "@/application/ports/item-repository";
import { createMissedRowsRepair, REPAIRED_CURSORS } from "@/application/sync/missed-rows-repair";

/** Rows a device missed through the pull cursor race fixed on 2026-12-22: one full pull again. */

let counter = 0;
const freshDb = () => openMuniDb(`muni-missed-rows-${Date.now()}-${counter++}`);
const CURSOR = "2026-12-20T08:00:00.000Z";

const KEPT: MetaKey[] = [
  // These four had no stored cursor before the server fix: what they hold now is right.
  "cookbookPullCursor",
  "quotePullCursor",
  "movieQuotePullCursor",
  "plantsGardenPullCursor",
];

describe("the missed rows repair", () => {
  it("covers every group, but the four that repaired themselves", () => {
    expect([...REPAIRED_CURSORS].sort()).toEqual([
      "codeProjectsPullCursor",
      "fitnessPullCursor",
      "memoriesGrowthPullCursor",
      "musicPracticePullCursor",
      "peoplePlacesPullCursor",
      "pullCursor",
      "readingDaysPullCursor",
    ]);
  });

  it("forgets those cursors once, and nothing else the device noted", async () => {
    const db = await freshDb();
    for (const key of [...REPAIRED_CURSORS, ...KEPT]) await db.put("meta", CURSOR, key);
    await db.put("meta", "device-a", "deviceId");
    await db.put("meta", "1766300000000-0-device-a", "hlcState");

    await createMissedRowsRepair(createIndexedDbPullCursorReset(db)).beforeSync();

    for (const key of REPAIRED_CURSORS) expect(await db.get("meta", key), key).toBeUndefined();
    for (const key of KEPT) expect(await db.get("meta", key), key).toBe(CURSOR);
    expect(await db.get("meta", "deviceId")).toBe("device-a");
    expect(await db.get("meta", "hlcState")).toBe("1766300000000-0-device-a");
    expect(await db.get("meta", "missedRowsRepair")).toBe("done");
  });

  it("never runs twice: not in this page, not in the next one, not in another tab", async () => {
    const db = await freshDb();
    const repair = createMissedRowsRepair(createIndexedDbPullCursorReset(db));
    await repair.beforeSync();
    await db.put("meta", CURSOR, "pullCursor");

    await repair.beforeSync();
    await createMissedRowsRepair(createIndexedDbPullCursorReset(db)).beforeSync();

    expect(await db.get("meta", "pullCursor")).toBe(CURSOR);
  });

  it("on a new device, only notes that there is nothing to repair", async () => {
    const db = await freshDb();
    await createMissedRowsRepair(createIndexedDbPullCursorReset(db)).beforeSync();
    expect(await db.getAllKeys("meta")).toEqual(["missedRowsRepair"]);
  });

  it("asks the device once per page, and again only after a failure, which never stops a sync", async () => {
    const resetOnce = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("storage busy"))
      .mockResolvedValue(undefined);
    const repair = createMissedRowsRepair({ resetOnce });

    await expect(repair.beforeSync()).resolves.toBeUndefined();
    await repair.beforeSync();
    await repair.beforeSync();

    expect(resetOnce).toHaveBeenCalledTimes(2);
  });

  it("writes all of it or nothing", async () => {
    const db = await freshDb();
    await db.put("meta", CURSOR, "pullCursor");
    const reset = createIndexedDbPullCursorReset(db);
    // The last key is not a valid one: the whole transaction must go.
    await expect(
      reset.resetOnce("missedRowsRepair", ["pullCursor", {} as MetaKey]),
    ).rejects.toThrow();
    expect(await db.get("meta", "pullCursor")).toBe(CURSOR);
    expect(await db.get("meta", "missedRowsRepair")).toBeUndefined();
  });
});
