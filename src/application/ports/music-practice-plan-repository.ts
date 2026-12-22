import type { PracticePlan } from "@/domain/practice-plan";
import type { ServerStamped } from "./music-practice-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface MusicPracticePlanRepository {
  get(id: string): Promise<PracticePlan | undefined>;
  getActive(): Promise<PracticePlan | undefined>;
  list(): Promise<PracticePlan[]>;
  upsert(plan: PracticePlan, options?: { enqueue?: boolean }): Promise<PracticePlan>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerMusicPracticePlanRepository extends PushTransactions<ServerMusicPracticePlanRepository> {
  findByIds(userId: string, ids: string[]): Promise<PracticePlan[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, plan: PracticePlan, serverTime?: string): Promise<PracticePlan>;
  /** Rows changed after `since`, oldest first, each with its server time. */
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<PracticePlan>[]>;
  listActive(userId: string): Promise<PracticePlan[]>;
  /** Clears `isActive` on the user's other live plans; `serverTime` as for `upsert`. */
  demoteOtherActivePlans(userId: string, exceptId: string, serverTime?: string): Promise<void>;
}
