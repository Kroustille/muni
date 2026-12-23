import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { ServerStamped } from "./fitness-remote-store";
import type { SyncedLocalStore } from "./memories-growth-repositories";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface FitnessWorkoutRepository {
  get(id: string): Promise<FitnessWorkoutLog | undefined>;
  list(): Promise<FitnessWorkoutLog[]>;
  getInProgress(): Promise<FitnessWorkoutLog | undefined>;
  upsert(log: FitnessWorkoutLog, options?: { enqueue?: boolean }): Promise<FitnessWorkoutLog>;
  /** With the contract of `SyncedLocalStore.update`: one transaction, the outbox included. */
  update: SyncedLocalStore<FitnessWorkoutLog>["update"];
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerFitnessWorkoutRepository extends PushTransactions<ServerFitnessWorkoutRepository> {
  findByIds(userId: string, ids: string[]): Promise<FitnessWorkoutLog[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, log: FitnessWorkoutLog, serverTime?: string): Promise<FitnessWorkoutLog>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<FitnessWorkoutLog>[]>;
}
