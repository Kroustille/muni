import type { IDBPDatabase } from "idb";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";
import type { MuniDb, MuniDbSchema } from "./db";

/** Synced row stores and the outbox that queues their rows for a push. */
type SyncedStores =
  | { rows: "fitnessSessionTemplates"; outbox: "fitnessSessionTemplateOutbox" }
  | { rows: "fitnessScheduledSessions"; outbox: "fitnessScheduledSessionOutbox" }
  | { rows: "fitnessWorkoutLogs"; outbox: "fitnessWorkoutOutbox" }
  | { rows: "fitnessSkipRecords"; outbox: "fitnessSkipOutbox" }
  | { rows: "fitnessUserSettings"; outbox: "fitnessSettingsOutbox" };

type RowOf<S extends SyncedStores> = MuniDbSchema[S["rows"]]["value"];

/**
 * Reads row `id` and writes what `resolve` returns in one readwrite transaction over the rows and
 * their outbox: a local write issued meanwhile waits for it, so it is never overwritten.
 */
export async function resolveRemoteRow<S extends SyncedStores>(
  db: MuniDb,
  stores: S,
  id: string,
  resolve: (local: RowOf<S> | undefined) => RemoteRowResolution<RowOf<S>>,
): Promise<void> {
  // The store pair is checked by the signature; idb cannot type a transaction over a union.
  const tx = (db as unknown as IDBPDatabase).transaction([stores.rows, stores.outbox], "readwrite");
  const done = tx.done;
  try {
    const rows = tx.objectStore(stores.rows);
    const outbox = tx.objectStore(stores.outbox);
    const { row, queued } = resolve((await rows.get(id)) as RowOf<S> | undefined);
    await rows.put(row);
    if (queued) await outbox.put({ id: row.id });
    else await outbox.delete(row.id);
  } catch (error) {
    try {
      tx.abort(); // nothing of this resolution is written
    } catch {
      // Already aborted by the failed request.
    }
    await done.catch(() => undefined);
    throw error;
  }
  await done;
}
