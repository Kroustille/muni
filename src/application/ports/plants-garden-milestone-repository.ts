import type { VegetableMilestone } from "@/domain/vegetable-milestone";
import type { PushTransactions, ServerStamped } from "./push-transactions";

export type Unsubscribe = () => void;

export interface PlantsGardenMilestoneRepository {
  get(id: string): Promise<VegetableMilestone | undefined>;
  listByCulture(cultureId: string): Promise<VegetableMilestone[]>;
  listAll(): Promise<VegetableMilestone[]>;
  listInRange(from: string, to: string): Promise<VegetableMilestone[]>;
  upsert(
    milestone: VegetableMilestone,
    options?: { enqueue?: boolean },
  ): Promise<VegetableMilestone>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerPlantsGardenMilestoneRepository extends PushTransactions<ServerPlantsGardenMilestoneRepository> {
  findByIds(userId: string, ids: string[]): Promise<VegetableMilestone[]>;
  findOnDay(
    userId: string,
    cultureId: string,
    milestoneType: string,
    day: string,
    excludeId?: string,
  ): Promise<VegetableMilestone | undefined>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    milestone: VegetableMilestone,
    serverTime?: string,
  ): Promise<VegetableMilestone>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<VegetableMilestone>[]>;
  listInRange(userId: string, from: string, to: string): Promise<VegetableMilestone[]>;
}
