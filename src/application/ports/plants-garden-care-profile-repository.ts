import type { PlantCareProfile } from "@/domain/plant-care-profile";
import type { PushTransactions, ServerStamped } from "./push-transactions";

export type Unsubscribe = () => void;

export interface PlantsGardenCareProfileRepository {
  get(id: string): Promise<PlantCareProfile | undefined>;
  list(): Promise<PlantCareProfile[]>;
  upsert(profile: PlantCareProfile, options?: { enqueue?: boolean }): Promise<PlantCareProfile>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerPlantsGardenCareProfileRepository extends PushTransactions<ServerPlantsGardenCareProfileRepository> {
  findByIds(userId: string, ids: string[]): Promise<PlantCareProfile[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, profile: PlantCareProfile, serverTime?: string): Promise<PlantCareProfile>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<PlantCareProfile>[]>;
}
