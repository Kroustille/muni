import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { ServerStamped } from "./fitness-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface FitnessScheduledSessionRepository {
  get(id: string): Promise<FitnessScheduledSession | undefined>;
  list(): Promise<FitnessScheduledSession[]>;
  /** Deleted ones included. */
  listAll(): Promise<FitnessScheduledSession[]>;
  listForDate(calendarDate: string): Promise<FitnessScheduledSession[]>;
  upsert(
    row: FitnessScheduledSession,
    options?: { enqueue?: boolean },
  ): Promise<FitnessScheduledSession>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerFitnessScheduledSessionRepository extends PushTransactions<ServerFitnessScheduledSessionRepository> {
  findByIds(userId: string, ids: string[]): Promise<FitnessScheduledSession[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    row: FitnessScheduledSession,
    serverTime?: string,
  ): Promise<FitnessScheduledSession>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<FitnessScheduledSession>[]>;
}
