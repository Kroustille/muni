import type { ItemWire } from "../../domain/item";
import type { PushTransactions } from "./push-transactions";

export type { ItemWire };

/**
 * Per-user item persistence for the server sync service.
 * Every data method is scoped by `userId`; `findByIds` acquires row locks and must run
 * inside `transaction`.
 */
export interface ServerItemRepository extends PushTransactions<ServerItemRepository> {
  /** `(user_id, id)` row locks for the given ids; omits missing rows. */
  findByIds(userId: string, ids: string[]): Promise<ItemWire[]>;

  upsert(userId: string, rows: ItemWire[]): Promise<void>;

  /** Ascending by `server_updated_at`, including soft-deleted rows. */
  listSince(userId: string, since: string | null, limit: number): Promise<ItemWire[]>;
}
