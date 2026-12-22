import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { ServerStamped } from "./fitness-remote-store";
import type { PushTransactions } from "./push-transactions";

export type Unsubscribe = () => void;

export interface FitnessSessionTemplateRepository {
  get(id: string): Promise<FitnessSessionTemplate | undefined>;
  list(): Promise<FitnessSessionTemplate[]>;
  upsert(
    template: FitnessSessionTemplate,
    options?: { enqueue?: boolean },
  ): Promise<FitnessSessionTemplate>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerFitnessSessionTemplateRepository extends PushTransactions<ServerFitnessSessionTemplateRepository> {
  findByIds(userId: string, ids: string[]): Promise<FitnessSessionTemplate[]>;
  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(
    userId: string,
    template: FitnessSessionTemplate,
    serverTime?: string,
  ): Promise<FitnessSessionTemplate>;
  pullSince(
    userId: string,
    since: Date | null,
    limit: number,
  ): Promise<ServerStamped<FitnessSessionTemplate>[]>;
}
