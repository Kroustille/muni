import type { ItemRepository } from "@/application/ports/item-repository";
import type {
  PeoplePlacesPayload,
  PeoplePlacesRemoteStore,
  PeoplePlacesSyncStores,
} from "@/application/ports/people-places-repositories";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";
import { advanceClockPast } from "@/application/sync/advance-clock";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
  type SyncedWire,
} from "@/application/sync/remote-rows";
import { mergePerson, personToWire, wireToPerson } from "@/domain/person";
import { mergePlace, placeToWire, wireToPlace } from "@/domain/place";

const PUSH_ATTEMPTS = 2;
const BACKOFF_MS = 1_000;
const MAX_PULL_PAGES = 20;
const CURSOR_KEY = "peoplePlacesPullCursor";

export type PeoplePlacesSyncEngine = {
  /** `pulled` counts the server rows written locally, so the caller knows to repair links. */
  run(): Promise<{ quarantined: { id: string; message: string }[]; pulled: number }>;
  readonly paused: boolean;
  resume(): void;
};

function table<T, W extends SyncedWire>(
  store: RemoteRowStore<T> & { get(id: string): Promise<T | undefined> },
  codec: Pick<SyncedTable<T, W>, "toWire" | "fromWire" | "merge">,
): SyncedTable<T, W> {
  return {
    get: (id) => store.get(id),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve),
    ...codec,
  };
}

function createApply(stores: PeoplePlacesSyncStores) {
  const persons = table(stores.persons, {
    toWire: (row) => personToWire(row),
    fromWire: wireToPerson,
    merge: mergePerson,
  });
  const places = table(stores.places, {
    toWire: (row) => placeToWire(row),
    fromWire: wireToPlace,
    merge: mergePlace,
  });
  return {
    async applyRemote(payload: PeoplePlacesPayload) {
      await applyRemoteRows(persons, payload.persons);
      await applyRemoteRows(places, payload.places);
    },
    async applyPushed(sent: PeoplePlacesPayload, answer: PeoplePlacesPayload) {
      await applyPushedRows(persons, sent.persons, answer.persons);
      await applyPushedRows(places, sent.places, answer.places);
    },
    async collectPushPayload(): Promise<PeoplePlacesPayload> {
      const [personRows, placeRows] = await Promise.all([
        collectQueuedRows(persons, () => stores.persons.outbox()),
        collectQueuedRows(places, () => stores.places.outbox()),
      ]);
      return { persons: personRows, places: placeRows };
    },
  };
}

/**
 * `/api/sync/people-places/*` (017): push the outboxes (2 attempts, 1 s apart; row errors are
 * quarantined, not retried), then pull page after page from `peoplePlacesPullCursor`. A session
 * that expired pauses the engine until `resume()`.
 */
export function createPeoplePlacesSyncEngine(deps: {
  meta: ItemRepository["meta"];
  remote: PeoplePlacesRemoteStore;
  stores: PeoplePlacesSyncStores;
  pullLimit: number;
  sleep: (ms: number) => Promise<void>;
}): PeoplePlacesSyncEngine {
  const sync = createApply(deps.stores);
  let paused = false;
  let running = false;

  const unauthenticated = (error: unknown) =>
    error instanceof RemoteStoreError && error.kind === "unauthenticated";

  return {
    get paused() {
      return paused;
    },

    resume() {
      paused = false;
    },

    async run() {
      const quarantined: { id: string; message: string }[] = [];
      let pulledRows = 0;
      if (paused || running) return { quarantined, pulled: pulledRows };
      running = true;
      try {
        const payload = await sync.collectPushPayload();
        if (payload.persons.length + payload.places.length > 0) {
          for (let attempt = 0; attempt < PUSH_ATTEMPTS; attempt++) {
            try {
              const answer = await deps.remote.push(payload);
              await advanceClockPast(deps.meta, answer);
              await sync.applyPushed(payload, answer);
              break;
            } catch (error) {
              // 023 FR-011: out of time, the connection stalled; the next run retries.
              if (error instanceof RequestTimeoutError) throw error;
              if (unauthenticated(error)) {
                paused = true;
                return { quarantined, pulled: pulledRows };
              }
              if (error instanceof RemoteStoreError && error.kind === "validation") {
                for (const row of error.rowErrors) {
                  quarantined.push({ id: row.id ?? String(row.index), message: row.message });
                }
                break;
              }
              if (attempt < PUSH_ATTEMPTS - 1) await deps.sleep(BACKOFF_MS);
              else throw error;
            }
          }
        }

        for (let page = 0; page < MAX_PULL_PAGES; page++) {
          const since = (await deps.meta.get(CURSOR_KEY)) ?? null;
          let pulled;
          try {
            pulled = await deps.remote.pull(since, deps.pullLimit);
          } catch (error) {
            if (unauthenticated(error)) {
              paused = true;
              return { quarantined, pulled: pulledRows };
            }
            throw error;
          }
          await advanceClockPast(deps.meta, pulled);
          await sync.applyRemote(pulled);
          pulledRows += pulled.persons.length + pulled.places.length;
          if (pulled.cursor) await deps.meta.set(CURSOR_KEY, pulled.cursor);
          if (!pulled.hasMore) break;
        }
      } finally {
        running = false;
      }
      return { quarantined, pulled: pulledRows };
    },
  };
}
