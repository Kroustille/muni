import type { ItemWire } from "../../domain/item";

export type { ItemWire };

export type RowError = { id?: string; index?: number; message: string };

export type RemoteStoreErrorKind = "unauthenticated" | "validation" | "network";

export class RemoteStoreError extends Error {
  constructor(
    readonly kind: RemoteStoreErrorKind,
    readonly rowErrors: RowError[] = [],
    message: string = kind,
  ) {
    super(message);
    this.name = "RemoteStoreError";
  }
}

/**
 * A sync request that ran out of time (023 FR-011): a network error, so every outbox keeps its
 * rows, that also ends its group's run. The connection stalled, so no retry happens in this run;
 * the next trigger tries again.
 */
export class RequestTimeoutError extends RemoteStoreError {
  constructor() {
    super("network", [], "request timed out");
    this.name = "RequestTimeoutError";
  }
}

export type PullResult = { items: ItemWire[]; cursor: string };

export interface RemoteStore {
  push(items: ItemWire[]): Promise<ItemWire[]>;
  pull(since: string | null, limit: number): Promise<PullResult>;
}
