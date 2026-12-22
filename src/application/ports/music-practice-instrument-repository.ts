import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticeInstrumentRepository {
  get(id: string): Promise<PracticeInstrument | undefined>;
  list(): Promise<PracticeInstrument[]>;
  upsert(
    instrument: PracticeInstrument,
    options?: { enqueue?: boolean },
  ): Promise<PracticeInstrument>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticeInstrumentRepository extends PushTransactions<ServerMusicPracticeInstrumentRepository> {
  findByIds(userId: string, ids: string[]): Promise<PracticeInstrument[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    instrument: PracticeInstrument,
    serverTime?: string,
  ): Promise<PracticeInstrument>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<PracticeInstrument>[]>;
}
