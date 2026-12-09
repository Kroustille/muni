import { describe, expect, it, vi } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMemoriesDeviceStore } from "@/adapters/indexeddb/memories-device-store";

let counter = 0;
const freshStore = async () =>
  createIndexedDbMemoriesDeviceStore(await openMuniDb(`muni-device-${(counter += 1)}`));

describe("IndexedDB memories device store", () => {
  it("keeps the Ce jour-là switch", async () => {
    const store = await freshStore();
    expect(await store.getPrefs()).toBeUndefined();
    await store.setPrefs({ onThisDayEnabled: false });
    expect(await store.getPrefs()).toEqual({ onThisDayEnabled: false });
  });

  it("remembers the dismissal for one calendar day only", async () => {
    const store = await freshStore();
    expect(await store.isOnThisDayDismissed("2026-12-09")).toBe(false);
    await store.dismissOnThisDay("2026-12-09", "2026-12-09T08:00:00.000Z");
    expect(await store.isOnThisDayDismissed("2026-12-09")).toBe(true);
    expect(await store.isOnThisDayDismissed("2026-12-10")).toBe(false);

    await store.dismissOnThisDay("2026-12-10", "2026-12-10T08:00:00.000Z");
    expect(await store.isOnThisDayDismissed("2026-12-09")).toBe(false);
    expect(await store.isOnThisDayDismissed("2026-12-10")).toBe(true);
  });

  it("stores the Fil de vie filter next to the preferences", async () => {
    const store = await freshStore();
    expect(await store.getTimelineFilter()).toBeUndefined();
    const filter = { souvenirs: true, achievements: false, goals: false, domains: ["book"] };
    await store.setTimelineFilter(filter);
    await store.setPrefs({ onThisDayEnabled: true });
    expect(await store.getTimelineFilter()).toEqual(filter);
    expect(await store.getPrefs()).toEqual({ onThisDayEnabled: true });
  });

  it("ignores a malformed preference document", async () => {
    const db = await openMuniDb(`muni-device-${(counter += 1)}`);
    await db.put("memoriesPrefs", { onThisDayEnabled: "oui" }, "prefs");
    expect(await createIndexedDbMemoriesDeviceStore(db).getPrefs()).toBeUndefined();
  });

  it("notifies after each write until unsubscribed", async () => {
    const store = await freshStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    await store.setPrefs({ onThisDayEnabled: false });
    await store.dismissOnThisDay("2026-12-09", "2026-12-09T08:00:00.000Z");
    await store.setTimelineFilter({});
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    await store.setPrefs({ onThisDayEnabled: true });
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
