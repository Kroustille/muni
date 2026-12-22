import type { ItemRepository } from "../ports/item-repository";
import type {
  MemoriesGrowthPayload,
  MemoriesGrowthRemoteStore,
  MemoriesGrowthSyncStores,
} from "../ports/memories-growth-repositories";
import { RemoteStoreError, RequestTimeoutError } from "../ports/remote-store";
import type { RemoteRowStore } from "../ports/remote-row-store";
import { advanceClockPast } from "./advance-clock";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
  type SyncedWire,
} from "./remote-rows";
import {
  achievementToWire,
  mergeAchievement,
  wireToAchievement,
  type AchievementWire,
} from "@/domain/achievement";
import {
  goalCheckinToWire,
  goalToWire,
  mergeGoal,
  mergeGoalCheckin,
  wireToGoal,
  wireToGoalCheckin,
  type GoalCheckinWire,
  type GoalWire,
} from "@/domain/goal";
import {
  mergeSouvenir,
  souvenirToWire,
  wireToSouvenir,
  type SouvenirWire,
} from "@/domain/souvenir";

const PUSH_ATTEMPTS = 2;
const BACKOFF_MS = 1_000;
const MAX_PULL_PAGES = 20;

export type MemoriesGrowthSyncEngine = {
  run(): Promise<{ quarantined: { id: string; message: string }[] }>;
  readonly paused: boolean;
  resume(): void;
};

type Codec<T, W extends SyncedWire> = Pick<SyncedTable<T, W>, "toWire" | "fromWire" | "merge">;

/** One synced entity: its local store (with its outbox) and how its rows map to the wire. */
type Entity<T, W extends SyncedWire> = SyncedTable<T, W> & { outbox(): Promise<string[]> };

function entity<T, W extends SyncedWire>(
  store: RemoteRowStore<T> & {
    get(id: string): Promise<T | undefined>;
    outbox(): Promise<string[]>;
  },
  codec: Codec<T, W>,
): Entity<T, W> {
  return {
    get: (id) => store.get(id),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve),
    outbox: () => store.outbox(),
    ...codec,
  };
}

const collect = <T, W extends SyncedWire>(table: Entity<T, W>): Promise<W[]> =>
  collectQueuedRows(table, () => table.outbox());

export function createMemoriesGrowthSyncEngine(deps: {
  meta: ItemRepository["meta"];
  remote: MemoriesGrowthRemoteStore;
  stores: MemoriesGrowthSyncStores;
  pullLimit: number;
  sleep: (ms: number) => Promise<void>;
}): MemoriesGrowthSyncEngine {
  const souvenirs = entity(deps.stores.souvenirs, {
    toWire: (r) => souvenirToWire(r),
    fromWire: wireToSouvenir,
    merge: mergeSouvenir,
  });
  const goals = entity(deps.stores.goals, {
    toWire: (r) => goalToWire(r),
    fromWire: wireToGoal,
    merge: mergeGoal,
  });
  const goalCheckins = entity(deps.stores.goalCheckins, {
    toWire: (r) => goalCheckinToWire(r),
    fromWire: wireToGoalCheckin,
    merge: mergeGoalCheckin,
  });
  const achievements = entity(deps.stores.achievements, {
    toWire: (r) => achievementToWire(r),
    fromWire: wireToAchievement,
    merge: mergeAchievement,
  });

  /**
   * Applies server rows locally. A row with a local edit the server lacks is merged per field
   * and stays queued, so neither a push answer nor a pull discards an edit not pushed yet.
   * Goals come before check-ins so a check-in never lands before its goal.
   */
  async function applyAll(payload: MemoriesGrowthPayload): Promise<void> {
    await applyRemoteRows(souvenirs, payload.souvenirs);
    await applyRemoteRows(goals, payload.goals);
    await applyRemoteRows(goalCheckins, payload.goalCheckins);
    await applyRemoteRows(achievements, payload.achievements);
  }

  /** The push answer: rows the server now holds in full leave the outbox. */
  async function applyPushed(sent: MemoriesGrowthPayload, answer: MemoriesGrowthPayload) {
    await applyPushedRows(souvenirs, sent.souvenirs, answer.souvenirs);
    await applyPushedRows(goals, sent.goals, answer.goals);
    await applyPushedRows(goalCheckins, sent.goalCheckins, answer.goalCheckins);
    await applyPushedRows(achievements, sent.achievements, answer.achievements);
  }

  let paused = false;
  let running = false;

  return {
    get paused() {
      return paused;
    },

    resume() {
      paused = false;
    },

    async run() {
      if (paused || running) return { quarantined: [] };
      running = true;
      const quarantined: { id: string; message: string }[] = [];
      try {
        const payload: MemoriesGrowthPayload = {
          souvenirs: await collect(souvenirs),
          goals: await collect(goals),
          goalCheckins: await collect(goalCheckins),
          achievements: await collect(achievements),
        };
        const pushCount =
          payload.souvenirs.length +
          payload.goals.length +
          payload.goalCheckins.length +
          payload.achievements.length;

        if (pushCount > 0) {
          for (let attempt = 0; attempt < PUSH_ATTEMPTS; attempt++) {
            try {
              const merged = await deps.remote.push(payload);
              await advanceClockPast(deps.meta, merged);
              await applyPushed(payload, merged);
              break;
            } catch (error) {
              // 023 FR-011: out of time, the connection stalled; the next run retries.
              if (error instanceof RequestTimeoutError) throw error;
              if (error instanceof RemoteStoreError && error.kind === "unauthenticated") {
                paused = true;
                return { quarantined };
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
          const since = (await deps.meta.get("memoriesGrowthPullCursor")) ?? null;
          let pulled;
          try {
            pulled = await deps.remote.pull(since, deps.pullLimit);
          } catch (error) {
            if (error instanceof RemoteStoreError && error.kind === "unauthenticated") {
              paused = true;
              return { quarantined };
            }
            throw error;
          }
          await advanceClockPast(deps.meta, pulled);
          await applyAll(pulled);
          if (pulled.cursor) await deps.meta.set("memoriesGrowthPullCursor", pulled.cursor);
          if (!pulled.hasMore) break;
        }
      } finally {
        running = false;
      }
      return { quarantined };
    },
  };
}
