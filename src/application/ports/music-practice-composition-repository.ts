import type { MusicComposition } from "@/domain/music-composition";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticeCompositionRepository {
  get(id: string): Promise<MusicComposition | undefined>;
  list(): Promise<MusicComposition[]>;
  /** Live and deleted rows (022: a stall claim on a deleted row still counts, rule S2). */
  listAll(): Promise<MusicComposition[]>;
  upsert(composition: MusicComposition, options?: { enqueue?: boolean }): Promise<MusicComposition>;
  /** As `SyncedLocalStore.update`: reads, writes and queues in one transaction. */
  update(
    id: string,
    change: (current: MusicComposition) => MusicComposition | null,
  ): Promise<{ before: MusicComposition; after: MusicComposition } | undefined>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeCompositionRepository extends PushTransactions<ServerMusicPracticeCompositionRepository> {
  findByIds(userId: string, ids: string[]): Promise<MusicComposition[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    composition: MusicComposition,
    serverTime?: string,
  ): Promise<MusicComposition>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<MusicComposition>[]>;
}
