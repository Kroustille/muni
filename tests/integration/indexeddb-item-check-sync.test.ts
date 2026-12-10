import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createItemUseCases } from "@/application/items";
import { createSyncEngine } from "@/application/sync/engine";
import type { ItemWire } from "@/domain/item";
import { deferred } from "../helpers/memory-synced-store";

/**
 * A shopping item checked right after it was added, while its creation push is on the wire (the
 * e2e « checks off a shopping item » flow): neither the push answer nor the pull that follows,
 * both without the check, take it back or take the row out of the outbox.
 */

const T0 = Date.parse("2026-12-10T18:00:00.000Z");
const SERVED_AT = "2026-12-10T18:00:01.000Z";
let counter = 0;
const idGenerator = {
  newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
};

describe("IndexedDB list items: a check made while the creation push is on the wire", () => {
  it("keeps the check through the push answer and the pull, then pushes it", async () => {
    const repository = createIndexedDbItemRepository(
      await openMuniDb(`muni-item-check-sync-${Date.now()}`),
    );
    // Stamps a millisecond apart, like a tap right after the add.
    let clock = T0;
    const items = createItemUseCases({ repository, idGenerator, now: () => (clock += 1) });
    const server = new Map<string, ItemWire>();
    const onTheWire = deferred<void>();
    const answer = deferred<void>();
    const sent: ItemWire[][] = [];
    const engine = createSyncEngine({
      repository,
      items,
      pullLimit: 50,
      now: () => clock,
      sleep: async () => {},
      remote: {
        push: async (wires) => {
          sent.push(wires);
          const held = wires.map((wire) => ({ ...wire, server_updated_at: SERVED_AT }));
          for (const wire of held) server.set(wire.id, wire);
          if (sent.length === 1) {
            onTheWire.resolve();
            await answer.promise;
          }
          return held;
        },
        pull: async () => ({ items: [...server.values()], cursor: SERVED_AT }),
      },
    });
    const lait = await items.createItem("shopping", "Lait");

    const run = engine.run();
    await onTheWire.promise;
    await items.updateItem(lait.id, { checked: true });
    answer.resolve();
    await run;

    expect(sent[0]?.[0]?.checked).toBe(false);
    expect((await repository.get(lait.id))?.checked).toBe(true);
    expect(await repository.outbox()).toEqual([lait.id]);

    await engine.run();
    expect(sent[1]?.[0]?.checked).toBe(true);
    expect(server.get(lait.id)?.checked).toBe(true);
    expect((await repository.get(lait.id))?.checked).toBe(true);
    expect(await repository.outbox()).toEqual([]);
  });
});
