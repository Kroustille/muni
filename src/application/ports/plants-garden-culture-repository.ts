import type { VegetableCulture } from "@/domain/vegetable-culture";
import type { PushTransactions, ServerStamped } from "./push-transactions";

export type Unsubscribe = () => void;

export interface PlantsGardenCultureRepository {
  get(id: string): Promise<VegetableCulture | undefined>;
  list(): Promise<VegetableCulture[]>;
  upsert(culture: VegetableCulture, options?: { enqueue?: boolean }): Promise<VegetableCulture>;
  /** The contract of `SyncedLocalStore.update`: one transaction, its outbox included. */
  update(
    id: string,
    change: (current: VegetableCulture) => VegetableCulture | null,
  ): Promise<{ before: VegetableCulture; after: VegetableCulture } | undefined>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerPlantsGardenCultureRepository extends PushTransactions<ServerPlantsGardenCultureRepository> {
  findByIds(userId: string, ids: string[]): Promise<VegetableCulture[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, culture: VegetableCulture, serverTime?: string): Promise<VegetableCulture>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<VegetableCulture>[]>;
}
