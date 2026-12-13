import type { PracticeLog } from "@/domain/practice-log";
import type { ServerStamped } from "./music-practice-remote-store";

export type Unsubscribe = () => void;

export interface MusicPracticeLogRepository {
  get(id: string): Promise<PracticeLog | undefined>;
  list(): Promise<PracticeLog[]>;
  upsert(log: PracticeLog, options?: { enqueue?: boolean }): Promise<PracticeLog>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeLogRepository {
  transaction<T>(fn: (repo: ServerMusicPracticeLogRepository) => Promise<T>): Promise<T>;
  findByIds(userId: string, ids: string[]): Promise<PracticeLog[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, log: PracticeLog, serverTime?: string): Promise<PracticeLog>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<PracticeLog>[]>;
}
