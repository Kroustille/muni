import type { IDBPDatabase } from "idb";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";
import type { MuniDb, MuniDbSchema } from "./db";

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

/**
 * Reads row `id` of `store` and writes what `resolve` returns in one readwrite transaction over
 * the rows and their outbox: a local write issued meanwhile waits for it, so it is never
 * overwritten. Returns what was written.
 */
export async function resolveRemoteRow<S extends SyncedRowStore>(
  db: MuniDb,
  store: S,
  id: string,
  resolve: (local: RowOf<S> | undefined) => RemoteRowResolution<RowOf<S>>,
): Promise<RemoteRowResolution<RowOf<S>>> {
  // The store names are checked by the signature; idb cannot type a transaction over a union.
  const outboxStore = OUTBOX_OF[store];
  const tx = (db as unknown as IDBPDatabase).transaction([store, outboxStore], "readwrite");
  const done = tx.done;
  let resolution: RemoteRowResolution<RowOf<S>>;
  try {
    const rows = tx.objectStore(store);
    const outbox = tx.objectStore(outboxStore);
    resolution = resolve((await rows.get(id)) as RowOf<S> | undefined);
    const { row, queued } = resolution;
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
  return resolution;
}
