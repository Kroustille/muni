import type { Item } from "../../src/domain/item";
import type {
  ItemQuery,
  ItemRepository,
  MetaKey,
  MetaStore,
  MetaValues,
  Unsubscribe,
} from "../../src/application/ports/item-repository";
import type {
  ReadingDayChange,
  ReadingDayStore,
} from "../../src/application/ports/reading-days-repositories";
import type { RemoteRowResolution } from "../../src/application/ports/remote-row-store";
import { compareHlc } from "../../src/domain/clock";

/** `stored` is the same clock as `next` or a later one (a malformed one gives way). */
function laterOrSame(stored: string, next: string): boolean {
  try {
    return compareHlc(stored, next) >= 0;
  } catch {
    return false;
  }
}

export class InMemoryItemRepository implements ItemRepository {
  private readonly items = new Map<string, Item>();
  private readonly pending = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly metaValues = new Map<MetaKey, MetaValues[MetaKey]>();

  /** `readingDays` (026): where `put` applies the reading days written with an item. */
  constructor(private readonly readingDays?: Pick<ReadingDayStore, "write">) {}

  readonly meta: MetaStore = {
    get: async <K extends MetaKey>(key: K) => this.metaValues.get(key) as MetaValues[K] | undefined,
    set: async <K extends MetaKey>(key: K, value: MetaValues[K]) => {
      // As the IndexedDB adapter (023): the clock never moves back, the device id is set once.
      const stored = this.metaValues.get(key);
      if (key === "deviceId" && stored !== undefined) return;
      if (
        key === "hlcState" &&
        stored !== undefined &&
        laterOrSame(stored as string, value as string)
      ) {
        return;
      }
      this.metaValues.set(key, value);
    },
  };

  async get(id: string): Promise<Item | undefined> {
    return this.items.get(id);
  }

  async put(
    item: Item,
    options: { enqueue: boolean; readingDays?: readonly ReadingDayChange[] },
  ): Promise<void> {
    if (options.readingDays?.length) await this.readingDays?.write(options.readingDays);
    this.items.set(item.id, item);
    if (options.enqueue) this.pending.add(item.id);
    for (const listener of [...this.listeners]) listener();
  }

  async query(query: ItemQuery = {}): Promise<Item[]> {
    return [...this.items.values()].filter(
      (item) =>
        (query.includeDeleted || item.deletedAt === null) &&
        (query.type === undefined || item.type === query.type) &&
        (query.status === undefined || item.status === query.status),
    );
  }

  async outbox(): Promise<string[]> {
    return [...this.pending];
  }

  /** Reads, resolves and writes in one step, like the IndexedDB transaction. */
  async resolveRemote(
    id: string,
    resolve: (local: Item | undefined) => RemoteRowResolution<Item>,
  ): Promise<void> {
    const { row, queued } = resolve(this.items.get(id));
    this.items.set(row.id, row);
    if (queued) this.pending.add(row.id);
    else this.pending.delete(row.id);
    for (const listener of [...this.listeners]) listener();
  }

  async clearOutbox(ids: string[]): Promise<void> {
    for (const id of ids) this.pending.delete(id);
  }

  subscribe(listener: () => void): Unsubscribe {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
