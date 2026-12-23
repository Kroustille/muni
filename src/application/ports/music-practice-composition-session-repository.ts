import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

/** Composition sessions on the device (022, IndexedDB store `musicPracticeCompositionSessions`). */
export interface MusicPracticeCompositionSessionRepository {
  get(id: string): Promise<CompositionSession | undefined>;
  /** Every stored session, deleted ones included (old notes hide behind them, FR-041). */
  listAll(): Promise<CompositionSession[]>;
  /** The stored sessions of one composition, deleted ones included (the `compositionId` index). */
  listByComposition(compositionId: string): Promise<CompositionSession[]>;
  upsert(session: CompositionSession, options?: { enqueue?: boolean }): Promise<CompositionSession>;
  /** Reads and writes in one transaction, the outbox included: as `SyncedLocalStore.update`. */
  update(
    id: string,
    change: (current: CompositionSession) => CompositionSession | null,
  ): Promise<{ before: CompositionSession; after: CompositionSession } | undefined>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeCompositionSessionRepository extends PushTransactions<ServerMusicPracticeCompositionSessionRepository> {
  findByIds(userId: string, ids: string[]): Promise<CompositionSession[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    session: CompositionSession,
    serverTime?: string,
  ): Promise<CompositionSession>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<CompositionSession>[]>;
}
