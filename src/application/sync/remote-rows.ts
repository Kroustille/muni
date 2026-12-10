import { hasFieldsNewerThan } from "@/domain/fitness/merge-lww";
import type { RemoteRowResolution, RemoteRowStore } from "@/application/ports/remote-row-store";

/** A synced row on the wire: its id and the HLC stamp of each field it last changed. */
export type SyncedWire = { id: string; fields_updated_at: Record<string, string> };

/** One synced table: its local store and how its rows map to the wire. */
export type SyncedTable<T, W extends SyncedWire> = RemoteRowStore<T> & {
  get(id: string): Promise<T | undefined>;
  toWire(row: T): W;
  fromWire(wire: W): T;
  merge(local: W, remote: W): W;
  /**
   * Whether `local` holds a change the server row lacks; by default, a field stamped later or
   * only locally. A table whose merge keeps entries from both sides says so here too.
   */
  holdsUnsynced?(local: W, remote: W): boolean;
};

/**
 * What a local row becomes once server row `remote` arrives. A local row holding a field change
 * the server lacks is merged with it and stays queued; otherwise the server row replaces it and
 * leaves the outbox, since the server holds every local field.
 */
export function resolveRemoteWire<T, W extends SyncedWire>(
  table: Pick<SyncedTable<T, W>, "toWire" | "fromWire" | "merge" | "holdsUnsynced">,
  local: T | undefined,
  remote: W,
): RemoteRowResolution<T> {
  if (local !== undefined) {
    const localWire = table.toWire(local);
    if ((table.holdsUnsynced ?? hasFieldsNewerThan)(localWire, remote)) {
      return { row: table.fromWire(table.merge(localWire, remote)), queued: true };
    }
  }
  return { row: table.fromWire(remote), queued: false };
}

/** Writes one server row in the transaction that reads the local row. */
export function applyRemoteRow<T, W extends SyncedWire>(
  table: SyncedTable<T, W>,
  remote: W,
): Promise<void> {
  return table.resolveRemote(remote.id, (local) => resolveRemoteWire(table, local, remote));
}

/** Writes server rows (a pull page) one by one; none reverts a local edit not pushed yet. */
export async function applyRemoteRows<T, W extends SyncedWire>(
  table: SyncedTable<T, W>,
  wires: W[],
): Promise<void> {
  for (const wire of wires) await applyRemoteRow(table, wire);
}

/**
 * Writes the answer to a push and dequeues the rows the server now holds in full; a pushed row the
 * answer leaves out is held by the server as it was sent. A row edited again while the push was
 * on the wire is merged with the answer and stays queued.
 */
export function applyPushedRows<T, W extends SyncedWire>(
  table: SyncedTable<T, W>,
  sent: W[],
  answer: W[],
): Promise<void> {
  const answered = new Set(answer.map((wire) => wire.id));
  return applyRemoteRows(table, [...answer, ...sent.filter((row) => !answered.has(row.id))]);
}

/** The wire form of every queued row of `table`. */
export async function collectQueuedRows<T, W extends SyncedWire>(
  table: Pick<SyncedTable<T, W>, "get" | "toWire">,
  outbox: () => Promise<string[]>,
): Promise<W[]> {
  const ids = await outbox();
  const rows = await Promise.all(ids.map((id) => table.get(id)));
  return rows
    .filter((row): row is NonNullable<typeof row> => row !== undefined)
    .map((row) => table.toWire(row));
}
