import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncStatusState } from "@/composition/client";
import {
  MIN_VISIBLE_MS,
  SYNCING_SHOW_DELAY_MS,
  createSyncStatusDisplay,
  createSyncStatusDisplayStore,
  nextSyncStatusCheck,
  reportSyncStatus,
  settleSyncStatusDisplay,
  type SyncStatusDisplay,
} from "@/components/sync-status-display";

/** Replays raw states at the given times, settling at each one, then settles at `at`. */
function replay(events: [number, SyncStatusState][], at: number): SyncStatusDisplay {
  let display = createSyncStatusDisplay(0);
  for (const [time, state] of events) display = reportSyncStatus(display, state, time);
  return settleSyncStatusDisplay(display, at);
}

describe("sync status display timing", () => {
  it("uses a delay of about a second and a minimum time on screen", () => {
    expect(SYNCING_SHOW_DELAY_MS).toBe(1_000);
    expect(MIN_VISIBLE_MS).toBeGreaterThanOrEqual(1_000);
  });

  it("shows nothing while idle", () => {
    const display = createSyncStatusDisplay(0);
    expect(display.shown).toBe("idle");
    expect(nextSyncStatusCheck(display)).toBeNull();
  });

  it("keeps a routine sync quiet: one that ends before the delay never shows", () => {
    const syncing = reportSyncStatus(createSyncStatusDisplay(0), "syncing", 0);
    expect(syncing.shown).toBe("idle");
    expect(nextSyncStatusCheck(syncing)).toBe(SYNCING_SHOW_DELAY_MS);

    const done = reportSyncStatus(syncing, "idle", 400);
    expect(done.shown).toBe("idle");
    expect(nextSyncStatusCheck(done)).toBeNull();
    expect(settleSyncStatusDisplay(done, 5_000).shown).toBe("idle");
  });

  it("shows « Synchronisation… » once a sync outlasts the delay", () => {
    expect(replay([[0, "syncing"]], SYNCING_SHOW_DELAY_MS - 1).shown).toBe("idle");
    const shown = replay([[0, "syncing"]], SYNCING_SHOW_DELAY_MS);
    expect(shown.shown).toBe("syncing");
    expect(shown.shownSince).toBe(SYNCING_SHOW_DELAY_MS);
    expect(nextSyncStatusCheck(shown)).toBeNull();
  });

  it("keeps a slow sync on screen for the minimum time so it never flickers", () => {
    const appeared = SYNCING_SHOW_DELAY_MS;
    const events: [number, SyncStatusState][] = [
      [0, "syncing"],
      [appeared, "syncing"],
      [appeared + 200, "idle"],
    ];
    const held = replay(events, appeared + 200);
    expect(held.shown).toBe("syncing");
    expect(nextSyncStatusCheck(held)).toBe(appeared + MIN_VISIBLE_MS);
    expect(settleSyncStatusDisplay(held, appeared + MIN_VISIBLE_MS - 1).shown).toBe("syncing");
    const gone = settleSyncStatusDisplay(held, appeared + MIN_VISIBLE_MS);
    expect(gone.shown).toBe("idle");
    expect(nextSyncStatusCheck(gone)).toBeNull();
  });

  it("hides a long sync as soon as it ends", () => {
    const display = replay(
      [
        [0, "syncing"],
        [SYNCING_SHOW_DELAY_MS, "syncing"],
        [6_000, "idle"],
      ],
      6_000,
    );
    expect(display.shown).toBe("idle");
  });

  it("keeps showing a sync that restarts while it is still on screen", () => {
    const appeared = SYNCING_SHOW_DELAY_MS;
    const restart = appeared + 100;
    let display = replay(
      [
        [0, "syncing"],
        [appeared, "syncing"],
        [appeared + 50, "idle"],
      ],
      appeared + 50,
    );
    display = reportSyncStatus(display, "syncing", restart);
    // Past the hold, and before the new run's own delay: still the same line, no gap.
    expect(settleSyncStatusDisplay(display, appeared + MIN_VISIBLE_MS + 10).shown).toBe(
      "syncing",
    );
    expect(nextSyncStatusCheck(display)).toBeNull();
  });

  it("shows « Hors ligne » at once and for as long as the device is offline", () => {
    const offline = reportSyncStatus(createSyncStatusDisplay(0), "offline", 100);
    expect(offline.shown).toBe("offline");
    expect(settleSyncStatusDisplay(offline, 60_000).shown).toBe("offline");
    expect(reportSyncStatus(offline, "idle", 60_000).shown).toBe("idle");
  });

  it("holds a brief offline blip for the minimum time instead of flashing it", () => {
    const display = replay(
      [
        [0, "offline"],
        [100, "idle"],
      ],
      100,
    );
    expect(display.shown).toBe("offline");
    expect(nextSyncStatusCheck(display)).toBe(MIN_VISIBLE_MS);
    expect(settleSyncStatusDisplay(display, MIN_VISIBLE_MS).shown).toBe("idle");
  });

  it("shows a pause at once, even over a sync on screen", () => {
    const display = replay(
      [
        [0, "syncing"],
        [SYNCING_SHOW_DELAY_MS, "syncing"],
        [SYNCING_SHOW_DELAY_MS + 10, "paused"],
      ],
      SYNCING_SHOW_DELAY_MS + 10,
    );
    expect(display.shown).toBe("paused");
    expect(display.shownSince).toBe(SYNCING_SHOW_DELAY_MS + 10);
  });

  it("switches to « Hors ligne » when the network drops during a quiet sync", () => {
    const display = replay(
      [
        [0, "syncing"],
        [300, "offline"],
      ],
      300,
    );
    expect(display.shown).toBe("offline");
  });

  it("lets a sync that starts right after « Hors ligne » wait for its own delay", () => {
    const back = 10_000;
    let display = replay(
      [
        [0, "offline"],
        [back, "syncing"],
      ],
      back,
    );
    expect(display.shown).toBe("idle");
    expect(nextSyncStatusCheck(display)).toBe(back + SYNCING_SHOW_DELAY_MS);
    display = reportSyncStatus(display, "idle", back + 300);
    expect(settleSyncStatusDisplay(display, back + 5_000).shown).toBe("idle");
  });
});

describe("sync status display store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function fakeSync() {
    let listener: ((state: SyncStatusState) => void) | undefined;
    const unsubscribe = vi.fn(() => {
      listener = undefined;
    });
    const subscribeRaw = vi.fn((next: (state: SyncStatusState) => void) => {
      listener = next;
      next("idle");
      return Promise.resolve(unsubscribe);
    });
    return {
      subscribeRaw,
      unsubscribe,
      emit: (state: SyncStatusState) => listener?.(state),
      get subscribed() {
        return listener !== undefined;
      },
    };
  }

  it("subscribes to the sync only while something displays it", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    expect(sync.subscribeRaw).not.toHaveBeenCalled();

    const off = store.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.subscribed).toBe(true);

    off();
    expect(sync.unsubscribe).toHaveBeenCalledOnce();
  });

  it("never notifies for a fast sync", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    const listener = vi.fn();
    store.subscribe(listener);
    await vi.advanceTimersByTimeAsync(0);

    sync.emit("syncing");
    await vi.advanceTimersByTimeAsync(400);
    sync.emit("idle");
    await vi.advanceTimersByTimeAsync(5_000);

    expect(store.shown()).toBe("idle");
    expect(listener).not.toHaveBeenCalled();
  });

  it("shows a slow sync after the delay and hides it after the minimum time", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    const seen: SyncStatusState[] = [];
    store.subscribe(() => seen.push(store.shown()));
    await vi.advanceTimersByTimeAsync(0);

    sync.emit("syncing");
    await vi.advanceTimersByTimeAsync(SYNCING_SHOW_DELAY_MS - 1);
    expect(store.shown()).toBe("idle");
    await vi.advanceTimersByTimeAsync(1);
    expect(store.shown()).toBe("syncing");

    sync.emit("idle");
    expect(store.shown()).toBe("syncing");
    await vi.advanceTimersByTimeAsync(MIN_VISIBLE_MS);
    expect(store.shown()).toBe("idle");
    expect(seen).toEqual(["syncing", "idle"]);
  });

  it("shows « Hors ligne » immediately", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    store.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);

    sync.emit("offline");
    expect(store.shown()).toBe("offline");
  });

  it("forgets a pending timer when the last viewer leaves", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    const off = store.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    sync.emit("syncing");
    off();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("unsubscribes a subscription that resolves after the last viewer left", async () => {
    const sync = fakeSync();
    const store = createSyncStatusDisplayStore({ subscribeRaw: sync.subscribeRaw });
    const off = store.subscribe(() => {});
    off();
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.unsubscribe).toHaveBeenCalledOnce();
  });
});
