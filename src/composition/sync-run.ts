import type { Connectivity } from "../application/ports/connectivity";
import type { MuniDb } from "../adapters/indexeddb/db";

export type PausableSyncEngine = {
  run(): Promise<unknown>;
  readonly paused: boolean;
  resume(): void;
};

/**
 * Two groups whose rows meet on the server: `child` rows point at `parent` rows, and the server
 * refuses a child row whose parent it lacks (023 T2316). While both have writes waiting, the
 * child starts once the parent's run has ended, and only if the parent has nothing left waiting.
 */
export type SyncDependency = {
  child: PausableSyncEngine;
  parent: PausableSyncEngine;
  childHasWrites(): Promise<boolean>;
  parentHasWrites(): Promise<boolean>;
};

/** A child group skipped for this run: its parent's writes could not leave. The next run retries. */
export class ParentWritesWaitingError extends Error {
  constructor() {
    super("parent group writes still waiting");
    this.name = "ParentWritesWaitingError";
  }
}

export type SyncRunLoopDeps = {
  engines: readonly PausableSyncEngine[];
  /** Groups that must send after another one (`crossGroupReferences`). */
  dependencies?: readonly SyncDependency[];
  connectivity: Connectivity;
  onStatus: (state: "syncing" | "idle" | "paused" | "offline") => void;
  onPauseScheduler: () => void;
};

async function runAfterParent(
  dependency: SyncDependency,
  runs: ReadonlyMap<PausableSyncEngine, Promise<unknown>>,
): Promise<unknown> {
  if ((await dependency.childHasWrites()) && (await dependency.parentHasWrites())) {
    await runs.get(dependency.parent)?.catch(() => undefined);
    if (await dependency.parentHasWrites()) throw new ParentWritesWaitingError();
  }
  return dependency.child.run();
}

export async function runSyncEngines(deps: SyncRunLoopDeps): Promise<void> {
  const { engines, dependencies = [], connectivity, onStatus, onPauseScheduler } = deps;
  if (engines.length === 0) return;
  if (!connectivity.isOnline()) {
    onStatus("offline");
    return;
  }
  onStatus("syncing");
  // 023 FR-009: every group at once, each with its own push-then-pull order. A failing group (a
  // rejected endpoint, a request out of time) never holds the others back.
  const runs = new Map<PausableSyncEngine, Promise<unknown>>();
  for (const engine of engines) {
    const dependency = dependencies.find((candidate) => candidate.child === engine);
    runs.set(engine, dependency ? runAfterParent(dependency, runs) : engine.run());
  }
  const results = await Promise.allSettled(runs.values());
  const anyFailed = results.some((result) => result.status === "rejected");
  const anyPaused = engines.some((engine) => engine.paused);
  if (anyPaused) {
    onPauseScheduler();
    onStatus("paused");
  } else if (anyFailed) {
    onStatus(connectivity.isOnline() ? "idle" : "offline");
  } else {
    onStatus("idle");
  }
}

/** The outboxes of the groups whose rows the server checks across groups. */
export type ReferencingOutbox = "cookbookOutbox" | "outbox" | "quoteOutbox" | "movieQuoteOutbox";

/** Whether an outbox holds a row: a write waiting to leave. */
export function outboxHasWrites(db: MuniDb) {
  return (outbox: ReferencingOutbox) => async (): Promise<boolean> => (await db.count(outbox)) > 0;
}

/**
 * The server's checks across sync groups (023 T2316, `assertRecipeCookbookRefs` and the quote
 * services): a recipe's cookbook, a book quote's book and a movie quote's film must already be
 * there, or the push answers 422. Every other foreign key stays inside one group.
 */
export function crossGroupReferences(
  groups: {
    cookbooks: PausableSyncEngine;
    items: PausableSyncEngine;
    bookQuotes: PausableSyncEngine;
    movieQuotes: PausableSyncEngine;
  },
  hasWrites: (outbox: ReferencingOutbox) => () => Promise<boolean>,
): SyncDependency[] {
  const after = (
    child: PausableSyncEngine,
    childOutbox: ReferencingOutbox,
    parent: PausableSyncEngine,
    parentOutbox: ReferencingOutbox,
  ): SyncDependency => ({
    child,
    parent,
    childHasWrites: hasWrites(childOutbox),
    parentHasWrites: hasWrites(parentOutbox),
  });
  return [
    after(groups.items, "outbox", groups.cookbooks, "cookbookOutbox"),
    after(groups.bookQuotes, "quoteOutbox", groups.items, "outbox"),
    after(groups.movieQuotes, "movieQuoteOutbox", groups.items, "outbox"),
  ];
}

export type SyncRunner = {
  /** The scheduler's « sync now »: joins the run in progress, if any. */
  run(): Promise<void>;
  /**
   * Sign-out's « sync now »: a run in progress may have read the outboxes before the last
   * write, so this waits for it, then runs once more and resolves when that run ends.
   */
  flush(): Promise<void>;
};

/** One sync run at a time (the engines skip overlapping runs and would report them done). */
export function createSyncRunner(runSync: () => Promise<void>): SyncRunner {
  let inFlight: Promise<void> | undefined;

  function run(): Promise<void> {
    inFlight ??= runSync().finally(() => {
      inFlight = undefined;
    });
    return inFlight;
  }

  return {
    run,
    async flush() {
      // A rejected run still ends: the next one starts from the outboxes as they are.
      if (inFlight) await inFlight.catch(() => undefined);
      await run();
    },
  };
}

export function wrapUseCasesAfterLocalWrite<T extends Record<string, unknown>>(
  useCases: T,
  writeKeys: readonly (keyof T)[],
  onLocalWrite: () => void,
): T {
  const wrapped = { ...useCases };
  for (const key of writeKeys) {
    const fn = useCases[key];
    if (typeof fn !== "function") continue;
    (wrapped as Record<string, unknown>)[key as string] = async (...args: unknown[]) => {
      const result = await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
      onLocalWrite();
      return result;
    };
  }
  return wrapped;
}
