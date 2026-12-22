import type { FitnessSkipRecord } from "@/domain/fitness/workout-log";
import type { ServerStamped } from "./fitness-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface FitnessSkipRepository {
  get(id: string): Promise<FitnessSkipRecord | undefined>;
  list(): Promise<FitnessSkipRecord[]>;
  upsert(record: FitnessSkipRecord, options?: { enqueue?: boolean }): Promise<FitnessSkipRecord>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerFitnessSkipRepository extends PushTransactions<ServerFitnessSkipRepository> {
  findByIds(userId: string, ids: string[]): Promise<FitnessSkipRecord[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    record: FitnessSkipRecord,
    serverTime?: string,
  ): Promise<FitnessSkipRecord>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<FitnessSkipRecord>[]>;
}
