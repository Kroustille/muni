import type { Cookbook } from "@/domain/cookbook";
import type { RemoteRowStore } from "./remote-row-store";
import type { PushTransactions, ServerStamped } from "./push-transactions";

export type Unsubscribe = () => void;

export interface CookbookRepository extends RemoteRowStore<Cookbook> {
  get(id: string): Promise<Cookbook | undefined>;
  listAll(): Promise<Cookbook[]>;
  upsert(cookbook: Cookbook, options?: { enqueue?: boolean }): Promise<Cookbook>;
  softDelete(id: string): Promise<void>;
  subscribe(listener: () => void): Unsubscribe;
  outbox(): Promise<string[]>;
  clearOutbox(ids: string[]): Promise<void>;
}

export interface ServerCookbookRepository extends PushTransactions<ServerCookbookRepository> {
  findByIds(userId: string, ids: string[]): Promise<Cookbook[]>;

  /** `serverTime`: when the server writes the row (the pull cursor); now by default. */
  upsert(userId: string, cookbook: Cookbook, serverTime?: string): Promise<Cookbook>;

  pullSince(userId: string, since: Date | null, limit: number): Promise<ServerStamped<Cookbook>[]>;
}
