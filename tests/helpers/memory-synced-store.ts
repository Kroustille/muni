import type { RemoteRowResolution } from "@/application/ports/remote-row-store";

/**
 * `SyncedLocalStore.update` over a map: reads and writes in one step, like the IndexedDB
 * transaction. `written` runs after a write, not when `change` returned null.
 */
export function updateStoredRow<T extends { id: string }>(
  rows: Map<string, T>,
  id: string,
  change: (current: T) => T | null,
  written: () => void = () => undefined,
): { before: T; after: T } | undefined {
  const before = rows.get(id);
  if (before === undefined) return undefined;
  const after = change(before);
  if (after === null) return { before, after: before };
  rows.set(id, structuredClone(after));
  written();
  return { before, after };
}

/**
 * An in-memory synced store with its outbox. `resolveRemote` reads, resolves and writes in one
 * step, like the IndexedDB transaction, so a test can tell a store that keeps local edits.
 */
export function memorySyncedStore<T extends { id: string }>() {
  const rows = new Map<string, T>();
  const queued = new Set<string>();
  return {
    rows,
    queued,
    get: async (id: string) => rows.get(id),
    list: async () => [...rows.values()],
    listAll: async () => [...rows.values()],
    listByComposition: async (compositionId: string) =>
      [...rows.values()].filter(
        (row) => (row as { compositionId?: string }).compositionId === compositionId,
      ),
    upsert: async (row: T, options: { enqueue?: boolean } = {}) => {
      rows.set(row.id, structuredClone(row));
      if (options.enqueue !== false) queued.add(row.id);
      return row;
    },
    update: async (id: string, change: (current: T) => T | null) =>
      updateStoredRow(rows, id, change, () => queued.add(id)),
    subscribe: () => () => undefined,
    outbox: async () => [...queued],
    clearOutbox: async (ids: string[]) => {
      for (const id of ids) queued.delete(id);
    },
    resolveRemote: async (
      id: string,
      resolve: (local: T | undefined) => RemoteRowResolution<T>,
    ) => {
      const { row, queued: stillQueued } = resolve(rows.get(id));
      rows.set(row.id, structuredClone(row));
      if (stillQueued) queued.add(row.id);
      else queued.delete(row.id);
    },
  };
}

/** A promise settled from outside, to hold a sync request on the wire. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** An HLC stamp `${wallMs}-0-${device}`. */
export const hlcStamp = (wallMs: number, device = "dddddddd-dddd-4ddd-8ddd-dddddddddddd") =>
  `${wallMs}-0-${device}`;
