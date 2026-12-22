import type { Achievement, AchievementWire } from "@/domain/achievement";
import type { Goal, GoalCheckin, GoalCheckinWire, GoalWire } from "@/domain/goal";
import type { Souvenir, SouvenirWire } from "@/domain/souvenir";
import type { PushTransactions } from "./push-transactions";
import type { RemoteRowStore } from "./remote-row-store";

export type Unsubscribe = () => void;

/** Local (IndexedDB) store for one synced 015 entity, with its own outbox. */
export interface SyncedLocalStore<T extends { id: string; deletedAt: string | null }> {
  get(id: string): Promise<T | undefined>;
  list(includeDeleted?: boolean): Promise<T[]>;
  upsert(row: T, options?: { enqueue?: boolean }): Promise<T>;
  /**
   * Reads and writes in one transaction, the outbox included, so no other write is lost between
   * the two. `change` returns null to write nothing: `after` is then `before`, and nobody is
   * told. `change` must not await anything. Undefined when there is no such row.
   */
  update(
    id: string,
    change: (current: T) => T | null,
  ): Promise<{ before: T; after: T } | undefined>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export type SouvenirStore = SyncedLocalStore<Souvenir>;
export type GoalStore = SyncedLocalStore<Goal>;
export type GoalCheckinStore = SyncedLocalStore<GoalCheckin>;
export type AchievementStore = SyncedLocalStore<Achievement>;

export type MemoriesGrowthLocalStores = {
  souvenirs: SouvenirStore;
  goals: GoalStore;
  goalCheckins: GoalCheckinStore;
  achievements: AchievementStore;
};

/** The local stores as the sync engine needs them: each also resolves server rows. */
export type MemoriesGrowthSyncStores = {
  souvenirs: SouvenirStore & RemoteRowStore<Souvenir>;
  goals: GoalStore & RemoteRowStore<Goal>;
  goalCheckins: GoalCheckinStore & RemoteRowStore<GoalCheckin>;
  achievements: AchievementStore & RemoteRowStore<Achievement>;
};

/** Server (Postgres) repository for one synced 015 entity; rows exchanged as wire objects. */
export interface ServerSyncedRepository<W extends { id: string }> extends PushTransactions<
  ServerSyncedRepository<W>
> {
  /** Must run inside `transaction`; locks rows FOR UPDATE. */
  findByIds(userId: string, ids: string[]): Promise<W[]>;
  /** Must run inside `transaction`. `wire.server_updated_at` is persisted. */
  upsert(userId: string, wire: W): Promise<W>;
  pullSince(userId: string, since: Date | null, limit: number): Promise<W[]>;
}

export type MemoriesGrowthServerRepositories = {
  souvenirs: ServerSyncedRepository<SouvenirWire>;
  goals: ServerSyncedRepository<GoalWire>;
  goalCheckins: ServerSyncedRepository<GoalCheckinWire> & {
    /** Ids among `goalIds` that exist (tombstones included) for `userId`. */
    existingGoalIds(userId: string, goalIds: string[]): Promise<Set<string>>;
  };
  achievements: ServerSyncedRepository<AchievementWire>;
};

export type MemoriesGrowthPayload = {
  souvenirs: SouvenirWire[];
  goals: GoalWire[];
  goalCheckins: GoalCheckinWire[];
  achievements: AchievementWire[];
};

export type MemoriesGrowthPullResult = MemoriesGrowthPayload & { cursor: string; hasMore: boolean };

export type MemoriesGrowthRemoteStore = {
  push(body: MemoriesGrowthPayload): Promise<MemoriesGrowthPayload>;
  pull(since: string | null, limit: number): Promise<MemoriesGrowthPullResult>;
};
