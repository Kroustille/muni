import type { ItemQuery, ItemRepository, MetaStore } from "../../application/ports/item-repository";
import { withPeopleFieldDefaults, type Item } from "../../domain/item";
import type { MuniDb } from "./db";
import { resolveRemoteRow } from "./remote-row";
import { compareHlc } from "../../domain/clock";

/** The later of two HLC clocks; a malformed stored one gives way. */
function laterClock(stored: string | undefined, next: string): string {
  if (stored === undefined) return next;
  try {
    return compareHlc(next, stored) > 0 ? next : stored;
  } catch {
    return next;
  }
}

/** Persists full domain `Item` documents; book catalog and library fields ride on the stored object. */
export function createIndexedDbItemRepository(db: MuniDb): ItemRepository {
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const meta: MetaStore = {
    async get(key) {
      return (await db.get("meta", key)) as never;
    },
    async set(key, value) {
      if (key !== "hlcState" && key !== "deviceId") {
        await db.put("meta", value, key);
        return;
      }
      // 023 T2316: the sync groups run at once, and each reads, advances and writes these two.
      // One transaction per write: the clock only moves forward, the device id is set once.
      const tx = db.transaction("meta", "readwrite");
      const stored = (await tx.store.get(key)) as string | undefined;
      const next = key === "deviceId" ? (stored ?? value) : laterClock(stored, value as string);
      if (next !== stored) await tx.store.put(next, key);
      await tx.done;
    },
  };

  return {
    meta,
    get: async (id) => {
      const item = await db.get("items", id);
      return item === undefined ? undefined : withPeopleFieldDefaults(item);
    },
    async put(item: Item, { enqueue }) {
      const tx = db.transaction(["items", "outbox"], "readwrite");
      try {
        await tx.objectStore("items").put(item);
        if (enqueue) await tx.objectStore("outbox").put({ id: item.id });
        await tx.done;
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // transaction already finished or aborted
        }
        await tx.done.catch(() => undefined);
        throw error;
      }
      notify();
    },
    async resolveRemote(id, resolve) {
      await resolveRemoteRow(db, "items", id, resolve);
      notify();
    },
    async query(query: ItemQuery = {}) {
      const all = query.type
        ? await db.getAllFromIndex("items", "type", query.type)
        : await db.getAll("items");
      return all
        .filter((item) => query.includeDeleted === true || item.deletedAt === null)
        .filter((item) => query.status === undefined || item.status === query.status)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(withPeopleFieldDefaults);
    },
    async outbox() {
      return (await db.getAllKeys("outbox")) as string[];
    },
    async clearOutbox(ids) {
      const tx = db.transaction("outbox", "readwrite");
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
