import { describe, expect, it, vi } from "vitest";

import type { Connectivity } from "@/application/ports/connectivity";
import {
  ParentWritesWaitingError,
  createSyncRunner,
  runSyncEngines,
  type PausableSyncEngine,
  type SyncDependency,
} from "@/composition/sync-run";

const online: Connectivity = {
  isOnline: () => true,
  onChange: () => () => undefined,
} as unknown as Connectivity;

function engine(run: () => Promise<unknown>, paused = false): PausableSyncEngine {
  return { run: vi.fn(run), paused, resume: vi.fn() };
}

/** An engine whose run ends only when the test says so; it records when it started and ended. */
function deferredEngine(name: string, log: string[]) {
  let finish!: () => void;
  let fail!: (error: unknown) => void;
  const run = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        log.push(`${name} start`);
        finish = () => {
          log.push(`${name} end`);
          resolve();
        };
        fail = (error) => {
          log.push(`${name} fail`);
          reject(error);
        };
      }),
  );
  const self = {
    engine: { run, paused: false, resume: vi.fn() } as PausableSyncEngine & { paused: boolean },
    finish: () => finish(),
    fail: (error: unknown) => fail(error),
  };
  return self;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("runSyncEngines in parallel (023 FR-009)", () => {
  it("starts every group before any of them ends, and ends once the last one has", async () => {
    const log: string[] = [];
    const groups = ["cookbooks", "items", "quotes", "fitness", "plants"].map((name) =>
      deferredEngine(name, log),
    );
    let ended = false;
    const run = runSyncEngines({
      engines: groups.map((group) => group.engine),
      connectivity: online,
      onStatus: vi.fn(),
      onPauseScheduler: vi.fn(),
    }).then(() => {
      ended = true;
    });

    await flush();
    expect(log).toEqual(
      groups.map(
        (_, index) => `${["cookbooks", "items", "quotes", "fitness", "plants"][index]} start`,
      ),
    );

    for (const group of groups.slice(0, -1)) group.finish();
    await flush();
    expect(ended).toBe(false);

    groups.at(-1)!.finish();
    await run;
    expect(ended).toBe(true);
  });

  it("reports « syncing » once before any group starts, then one final state", async () => {
    const states: string[] = [];
    const log: string[] = [];
    const a = deferredEngine("a", log);
    const b = deferredEngine("b", log);
    const run = runSyncEngines({
      engines: [a.engine, b.engine],
      connectivity: online,
      onStatus: (state) => states.push(`${state} after ${log.length} starts`),
      onPauseScheduler: vi.fn(),
    });
    await flush();
    a.finish();
    b.finish();
    await run;

    expect(states).toEqual(["syncing after 0 starts", "idle after 4 starts"]);
  });

  it("lets the other groups finish when one fails, then ends idle while online", async () => {
    const log: string[] = [];
    const failing = deferredEngine("items", log);
    const others = [deferredEngine("quotes", log), deferredEngine("plants", log)];
    const onStatus = vi.fn();
    const run = runSyncEngines({
      engines: [failing.engine, ...others.map((other) => other.engine)],
      connectivity: online,
      onStatus,
      onPauseScheduler: vi.fn(),
    });

    await flush();
    failing.fail(new Error("request timed out"));
    await flush();
    for (const other of others) other.finish();
    await run;

    expect(log).toContain("quotes end");
    expect(log).toContain("plants end");
    expect(onStatus.mock.calls.map(([state]) => state)).toEqual(["syncing", "idle"]);
  });

  it("ends offline when a group failed because the connection went away", async () => {
    let isOnline = true;
    const connectivity = { isOnline: () => isOnline, onChange: () => () => undefined } as never;
    const onStatus = vi.fn();

    await runSyncEngines({
      engines: [
        engine(async () => {
          isOnline = false;
          throw new Error("offline");
        }),
        engine(() => Promise.resolve()),
      ],
      connectivity,
      onStatus,
      onPauseScheduler: vi.fn(),
    });

    expect(onStatus.mock.calls.map(([state]) => state)).toEqual(["syncing", "offline"]);
  });

  it("pauses the scheduler once when every group answered 401", async () => {
    const groups = [1, 2, 3].map(() => {
      const group: PausableSyncEngine & { paused: boolean } = {
        paused: false,
        resume: vi.fn(),
        run: vi.fn(async () => {
          group.paused = true;
        }),
      };
      return group;
    });
    const onPauseScheduler = vi.fn();
    const onStatus = vi.fn();

    await runSyncEngines({ engines: groups, connectivity: online, onStatus, onPauseScheduler });

    expect(onPauseScheduler).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls.map(([state]) => state)).toEqual(["syncing", "paused"]);
  });

  it("starts nothing offline and says so", async () => {
    const offline = { isOnline: () => false, onChange: () => () => undefined } as never;
    const idle = engine(() => Promise.resolve());
    const onStatus = vi.fn();

    await runSyncEngines({
      engines: [idle],
      connectivity: offline,
      onStatus,
      onPauseScheduler: vi.fn(),
    });

    expect(idle.run).not.toHaveBeenCalled();
    expect(onStatus.mock.calls.map(([state]) => state)).toEqual(["offline"]);
  });
});

/**
 * 023 T2316: three server checks cross groups (a recipe's cookbook, a quote's book, a movie
 * quote's film). Their child group sends its writes only after the parent group, as the
 * sequential run did, and only when both have writes waiting.
 */
describe("runSyncEngines with groups whose rows point at another group's", () => {
  function dependency(
    child: PausableSyncEngine,
    parent: PausableSyncEngine,
    writes: { child: () => boolean; parent: () => boolean },
  ): SyncDependency {
    return {
      child,
      parent,
      childHasWrites: async () => writes.child(),
      parentHasWrites: async () => writes.parent(),
    };
  }

  async function run(engines: PausableSyncEngine[], dependencies: SyncDependency[]) {
    const onStatus = vi.fn();
    const done = runSyncEngines({
      engines,
      dependencies,
      connectivity: online,
      onStatus,
      onPauseScheduler: vi.fn(),
    });
    return { done, onStatus };
  }

  it("runs the child after its parent when both have writes waiting", async () => {
    const log: string[] = [];
    const cookbooks = deferredEngine("cookbooks", log);
    const items = deferredEngine("items", log);
    let cookbookWrites = true;
    const { done, onStatus } = await run(
      [cookbooks.engine, items.engine],
      [
        dependency(items.engine, cookbooks.engine, {
          child: () => true,
          parent: () => cookbookWrites,
        }),
      ],
    );

    await flush();
    expect(log).toEqual(["cookbooks start"]);
    cookbookWrites = false;
    cookbooks.finish();
    await flush();
    expect(log).toEqual(["cookbooks start", "cookbooks end", "items start"]);
    items.finish();
    await done;
    expect(onStatus).toHaveBeenLastCalledWith("idle");
  });

  it("starts the child at once when it has nothing to send", async () => {
    const log: string[] = [];
    const items = deferredEngine("items", log);
    const quotes = deferredEngine("quotes", log);
    const { done } = await run(
      [items.engine, quotes.engine],
      [dependency(quotes.engine, items.engine, { child: () => false, parent: () => true })],
    );

    await flush();
    expect(log).toEqual(["items start", "quotes start"]);
    items.finish();
    quotes.finish();
    await done;
  });

  it("starts the child at once when its parent has nothing to send", async () => {
    const log: string[] = [];
    const items = deferredEngine("items", log);
    const quotes = deferredEngine("quotes", log);
    const { done } = await run(
      [items.engine, quotes.engine],
      [dependency(quotes.engine, items.engine, { child: () => true, parent: () => false })],
    );

    await flush();
    expect(log).toEqual(["items start", "quotes start"]);
    quotes.finish();
    items.finish();
    await done;
  });

  it("keeps the child's writes for the next run when the parent's could not leave", async () => {
    const log: string[] = [];
    const items = deferredEngine("items", log);
    const quotes = deferredEngine("quotes", log);
    const { done, onStatus } = await run(
      [items.engine, quotes.engine],
      [dependency(quotes.engine, items.engine, { child: () => true, parent: () => true })],
    );

    await flush();
    items.fail(new Error("request timed out"));
    await done;

    expect(quotes.engine.run).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith("idle");
  });

  it("chains a grandchild through its parent: cookbooks, then items, then quotes", async () => {
    const log: string[] = [];
    const cookbooks = deferredEngine("cookbooks", log);
    const items = deferredEngine("items", log);
    const quotes = deferredEngine("quotes", log);
    const movieQuotes = deferredEngine("movie quotes", log);
    const writes = { cookbooks: true, items: true };
    const { done } = await run(
      [cookbooks.engine, items.engine, quotes.engine, movieQuotes.engine],
      [
        dependency(items.engine, cookbooks.engine, {
          child: () => writes.items,
          parent: () => writes.cookbooks,
        }),
        dependency(quotes.engine, items.engine, { child: () => true, parent: () => writes.items }),
        dependency(movieQuotes.engine, items.engine, {
          child: () => true,
          parent: () => writes.items,
        }),
      ],
    );

    await flush();
    expect(log).toEqual(["cookbooks start"]);
    writes.cookbooks = false;
    cookbooks.finish();
    await flush();
    expect(log).toEqual(["cookbooks start", "cookbooks end", "items start"]);
    writes.items = false;
    items.finish();
    await flush();
    expect(log.slice(3)).toEqual(["items end", "quotes start", "movie quotes start"]);
    quotes.finish();
    movieQuotes.finish();
    await done;
  });

  it("names the skipped run so the failure is told apart", () => {
    expect(new ParentWritesWaitingError()).toBeInstanceOf(Error);
    expect(new ParentWritesWaitingError().name).toBe("ParentWritesWaitingError");
  });
});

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
