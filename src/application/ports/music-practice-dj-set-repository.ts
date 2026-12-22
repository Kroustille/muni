import type { DjSet } from "@/domain/dj-set";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticeDjSetRepository {
  get(id: string): Promise<DjSet | undefined>;
  list(): Promise<DjSet[]>;
  upsert(djSet: DjSet, options?: { enqueue?: boolean }): Promise<DjSet>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeDjSetRepository extends PushTransactions<ServerMusicPracticeDjSetRepository> {
  findByIds(userId: string, ids: string[]): Promise<DjSet[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, djSet: DjSet, serverTime?: string): Promise<DjSet>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(userId: string, since: Date | null, limit: number): Promise<ServerStamped<DjSet>[]>;
}
