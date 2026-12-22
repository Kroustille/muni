import type { IDBPDatabase } from "idb";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";
import type { MuniDb, MuniDbSchema } from "./db";
import { sameStoredRow } from "./same-row";

/** Each synced row store and the outbox that queues its rows for a push. */
const OUTBOX_OF = {
  items: "outbox",
  bookQuotes: "quoteOutbox",
  movieQuotes: "movieQuoteOutbox",
  cookbooks: "cookbookOutbox",
  fitnessSessionTemplates: "fitnessSessionTemplateOutbox",
  fitnessScheduledSessions: "fitnessScheduledSessionOutbox",
  fitnessWorkoutLogs: "fitnessWorkoutOutbox",
  fitnessSkipRecords: "fitnessSkipOutbox",
  fitnessUserSettings: "fitnessSettingsOutbox",
  musicPracticeCompositions: "musicPracticeCompositionOutbox",
  musicPracticeDjSets: "musicPracticeDjSetOutbox",
  musicPracticeInstruments: "musicPracticeInstrumentOutbox",
  musicPracticeExercises: "musicPracticeExerciseOutbox",
  musicPracticePlans: "musicPracticePlanOutbox",
  musicPracticeLogs: "musicPracticeLogOutbox",
  musicPracticeLearningPieces: "musicPracticeLearningPieceOutbox",
  musicPracticeCompositionSessions: "musicPracticeCompositionSessionOutbox",
  plants: "plantsOutbox",
  plantCareEvents: "plantCareEventOutbox",
  plantCareProfiles: "plantCareProfileOutbox",
  vegetableCultures: "vegetableCultureOutbox",
  vegetableMilestones: "vegetableMilestoneOutbox",
  souvenirs: "souvenirOutbox",
  goals: "goalOutbox",
  goalCheckins: "goalCheckinOutbox",
  achievements: "achievementOutbox",
  codeProjects: "codeProjectOutbox",
  codeProgress: "codeProgressOutbox",
  persons: "personOutbox",
  places: "placeOutbox",
  readingDays: "readingDayOutbox",
} as const satisfies Partial<Record<keyof MuniDbSchema, keyof MuniDbSchema>>;

export type SyncedRowStore = keyof typeof OUTBOX_OF;

type RowOf<S extends SyncedRowStore> = MuniDbSchema[S]["value"];

type Rows = { put(row: never): Promise<unknown> };
type Outbox = {
  getKey(id: string): Promise<unknown>;
  put(entry: never): Promise<unknown>;
  delete(id: string): Promise<unknown>;
};

/**
 * Stores what a server row became, and queues or dequeues it. Writes only what differs, and tells
 * whether anything did: a row received again as it is must wake no screen, since each one reads
 * its whole list again.
 */
export async function writeResolved(
  rows: Rows,
  outbox: Outbox,
  stored: object | undefined,
  next: { id: string },
  queued: boolean,
): Promise<boolean> {
  const changed = stored === undefined || !sameStoredRow(stored, next);
  const requeued = ((await outbox.getKey(next.id)) !== undefined) !== queued;
  if (changed) await rows.put(next as never);
  if (requeued && queued) await outbox.put({ id: next.id } as never);
  else if (requeued) await outbox.delete(next.id);
  return changed || requeued;
}

/**
 * Reads row `id` of `store` and writes what `resolve` returns in one readwrite transaction over
 * the rows and their outbox: a local write issued meanwhile waits for it, so it is never
 * overwritten.
 */
export async function resolveRemoteRow<S extends SyncedRowStore>(
  db: MuniDb,
  store: S,
  id: string,
  resolve: (local: RowOf<S> | undefined) => RemoteRowResolution<RowOf<S>>,
): Promise<{ row: RowOf<S>; written: boolean }> {
  // The store names are checked by the signature; idb cannot type a transaction over a union.
  const outboxStore = OUTBOX_OF[store];
  const tx = (db as unknown as IDBPDatabase).transaction([store, outboxStore], "readwrite");
  const done = tx.done;
  let result: { row: RowOf<S>; written: boolean };
  try {
    const rows = tx.objectStore(store);
    const outbox = tx.objectStore(outboxStore);
    const stored = (await rows.get(id)) as RowOf<S> | undefined;
    const { row, queued } = resolve(stored);
    result = { row, written: await writeResolved(rows, outbox, stored, row, queued) };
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
  return result;
}
