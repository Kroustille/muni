import { describe, expect, it, vi } from "vitest";

import type { Connectivity } from "@/application/ports/connectivity";
import {
  createSyncRunner,
  runSyncEngines,
  type PausableSyncEngine,
} from "@/composition/sync-run";

const online: Connectivity = {
  isOnline: () => true,
  onChange: () => () => undefined,
} as unknown as Connectivity;

function engine(run: () => Promise<unknown>, paused = false): PausableSyncEngine {
  return { run: vi.fn(run), paused, resume: vi.fn() };
}

describe("runSyncEngines", () => {
  it("keeps running later engines when an earlier one fails", async () => {
    const failing = engine(() => Promise.reject(new Error("403")));
    const items = engine(() => Promise.resolve());
    const quotes = engine(() => Promise.resolve());
    const onStatus = vi.fn();

    await runSyncEngines({
      engines: [failing, items, quotes],
      connectivity: online,
      onStatus,
      onPauseScheduler: vi.fn(),
    });

    expect(items.run).toHaveBeenCalledTimes(1);
    expect(quotes.run).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("idle");
  });

  it("pauses the scheduler when an engine is paused", async () => {
    const paused = engine(() => Promise.resolve(), true);
    const onPauseScheduler = vi.fn();
    const onStatus = vi.fn();

    await runSyncEngines({
      engines: [paused, engine(() => Promise.resolve())],
      connectivity: online,
      onStatus,
      onPauseScheduler,
    });

    expect(onPauseScheduler).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith("paused");
  });
});

describe("createSyncRunner", () => {
  function deferredRuns() {
    const pending: (() => void)[] = [];
    const runSync = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          pending.push(resolve);
        }),
    );
    const finishNext = () => pending.shift()?.();
    return { runSync, finishNext };
  }

  it("joins the run in progress instead of starting a second one", async () => {
    const { runSync, finishNext } = deferredRuns();
    const runner = createSyncRunner(runSync);

    const first = runner.run();
    const second = runner.run();
    expect(runSync).toHaveBeenCalledTimes(1);

    finishNext();
    await Promise.all([first, second]);
    void runner.run();
    expect(runSync).toHaveBeenCalledTimes(2);
  });

  it("flushes with a fresh run after the one in progress, which may predate the last write", async () => {
    const { runSync, finishNext } = deferredRuns();
    const runner = createSyncRunner(runSync);

    void runner.run();
    let flushed = false;
    const flush = runner.flush().then(() => {
      flushed = true;
    });
    expect(runSync).toHaveBeenCalledTimes(1);

    finishNext();
    await vi.waitFor(() => expect(runSync).toHaveBeenCalledTimes(2));
    expect(flushed).toBe(false);

    finishNext();
    await flush;
    expect(flushed).toBe(true);
  });

  it("flushes right away when nothing is running, and survives a failed run", async () => {
    const runSync = vi.fn(() => Promise.reject(new Error("offline")));
    const runner = createSyncRunner(runSync);

    await expect(runner.flush()).rejects.toThrow("offline");
    expect(runSync).toHaveBeenCalledTimes(1);

    await expect(runner.run()).rejects.toThrow("offline");
    expect(runSync).toHaveBeenCalledTimes(2);
  });
});
