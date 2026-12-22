import type { ItemQuery, ItemRepository, MetaStore } from "../../application/ports/item-repository";
import {
  holdsUnknownChanges,
  readStoredItem,
  STORED_ITEM_FIELDS,
  unknownItemEntries,
  withUnknownItemEntries,
  type Item,
  type StoredItemFields,
} from "../../domain/item";
import type { MuniDb } from "./db";
import { compareHlc } from "../../domain/clock";
import { applyReadingDayChanges, readingDayChannel } from "./reading-days-repository";
import { writeResolved } from "./remote-row";

/** The later of two HLC clocks; a malformed stored one gives way. */
function laterClock(stored: string | undefined, next: string): string {
  if (stored === undefined) return next;
  try {
    return compareHlc(next, stored) > 0 ? next : stored;
  } catch {
    return next;
  }
}

/**
 * Persists full domain `Item` documents; book catalog and library fields ride on the stored object.
 * 025 release 1: a row a newer build wrote (in another tab of this device) may hold keys `known`
 * lacks. Reads drop them, writes keep them, and the push leaves such a row for the newer build.
 * `known` is narrowed only by tests that play an older build.
 */
export function createIndexedDbItemRepository(
  db: MuniDb,
  known: StoredItemFields = STORED_ITEM_FIELDS,
): ItemRepository {
  const read = (row: Item): Item => readStoredItem(row, known);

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
      return item === undefined ? undefined : read(item);
    },
    async holdsUnknownChanges(id) {
      const item = await db.get("items", id);
      return item !== undefined && holdsUnknownChanges(unknownItemEntries(item, known));
    },
    async put(item: Item, { enqueue, readingDays = [] }) {
      // 026 D3: the item and its reading days are written together, or not at all.
      const tx = db.transaction(
        readingDays.length > 0
          ? ["items", "outbox", "readingDays", "readingDayOutbox"]
          : ["items", "outbox"],
        "readwrite",
      );
      let daysChanged = false;
      try {
        const items = tx.objectStore("items");
        const stored = await items.get(item.id);
        await items.put(
          stored === undefined
            ? item
            : withUnknownItemEntries(item, unknownItemEntries(stored, known)),
        );
        if (enqueue) await tx.objectStore("outbox").put({ id: item.id });
        if (readingDays.length > 0) {
          daysChanged = await applyReadingDayChanges(
            tx.objectStore("readingDays"),
            tx.objectStore("readingDayOutbox"),
            readingDays,
          );
        }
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
      if (daysChanged) readingDayChannel(db).notify();
    },
    async resolveRemote(id, resolve) {
      const tx = db.transaction(["items", "outbox"], "readwrite");
      const done = tx.done;
      let written: boolean;
      try {
        const items = tx.objectStore("items");
        const outbox = tx.objectStore("outbox");
        const stored = await items.get(id);
        const unknown = stored === undefined ? null : unknownItemEntries(stored, known);
        // A newer build's change this build cannot see stays queued for that build to push.
        const heldBack =
          unknown !== null &&
          holdsUnknownChanges(unknown) &&
          (await outbox.getKey(id)) !== undefined;
        const { row, queued } = resolve(stored === undefined ? undefined : read(stored));
        const next = unknown === null ? row : withUnknownItemEntries(row, unknown);
        written = await writeResolved(items, outbox, stored, next, queued || heldBack);
      } catch (error) {
        try {
          tx.abort(); // nothing of this resolution is written
        } catch {
          // Already aborted by the failed request.
        }
        await done.catch(() => undefined);
        throw error;
      }
      await done;
      if (written) notify();
    },
    async query(query: ItemQuery = {}) {
      const all = query.type
        ? await db.getAllFromIndex("items", "type", query.type)
        : await db.getAll("items");
      return all
        .filter((item) => query.includeDeleted === true || item.deletedAt === null)
        .filter((item) => query.status === undefined || item.status === query.status)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(read);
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
