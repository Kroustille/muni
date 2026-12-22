import type { VegetableCulture } from "@/domain/vegetable-culture";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface PlantsGardenCultureRepository {
  get(id: string): Promise<VegetableCulture | undefined>;
  list(): Promise<VegetableCulture[]>;
  upsert(culture: VegetableCulture, options?: { enqueue?: boolean }): Promise<VegetableCulture>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerPlantsGardenCultureRepository extends PushTransactions<ServerPlantsGardenCultureRepository> {
  findByIds(userId: string, ids: string[]): Promise<VegetableCulture[]>;
  upsert(userId: string, culture: VegetableCulture): Promise<VegetableCulture>;
  pullSince(userId: string, since: Date | null, limit: number): Promise<VegetableCulture[]>;
}
