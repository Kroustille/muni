import type { Cookbook } from "@/domain/cookbook";
import type { RemoteRowStore } from "./remote-row-store";
import type { PushTransactions } from "./push-transactions";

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

  upsert(userId: string, cookbook: Cookbook): Promise<Cookbook>;

  pullSince(userId: string, since: Date | null, limit: number): Promise<Cookbook[]>;
}
