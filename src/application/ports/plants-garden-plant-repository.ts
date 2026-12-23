import type { Plant } from "@/domain/plant";
import type { PushTransactions, ServerStamped } from "./push-transactions";

export type Unsubscribe = () => void;

export interface PlantsGardenPlantRepository {
  get(id: string): Promise<Plant | undefined>;
  list(includeDeleted?: boolean): Promise<Plant[]>;
  upsert(plant: Plant, options?: { enqueue?: boolean }): Promise<Plant>;
  /** The contract of `SyncedLocalStore.update`: one transaction, its outbox included. */
  update(
    id: string,
    change: (current: Plant) => Plant | null,
  ): Promise<{ before: Plant; after: Plant } | undefined>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerPlantsGardenPlantRepository extends PushTransactions<ServerPlantsGardenPlantRepository> {
  findByIds(userId: string, ids: string[]): Promise<Plant[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, plant: Plant, serverTime?: string): Promise<Plant>;
  pullSince(userId: string, since: Date | null, limit: number): Promise<ServerStamped<Plant>[]>;
}
