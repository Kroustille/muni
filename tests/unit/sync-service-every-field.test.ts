import { describe, expect, it } from "vitest";

import { createSyncService } from "@/application/server/sync-service";
import { itemToWire, newItem, type ItemWire } from "@/domain/item";
import { InMemoryServerItemRepository } from "../helpers/in-memory-server-item-repository";

/**
 * The server merges a pushed row with the stored one field by field: a device that pushes a row
 * edited on a stale copy never reverts a field another device changed since.
 */

const USER = "00000000-0000-4000-8000-000000000001";
const STORED_AT = "2026-01-01T00:00:00.000Z";
const BASE = "1767261600000-0-device-a";
const STALE = "1767261630000-0-device-a";
const FRESH = "1767261660000-0-device-b";
const LATEST = "1767261690000-0-device-a";

function row(type: ItemWire["type"], overrides: Partial<ItemWire>): ItemWire {
  const base = itemToWire(
    newItem({
      id: "33333333-3333-4333-8333-333333333333",
      type,
      title: type === "recipe" ? "Ratatouille" : "La Peste",
      createdAt: "2026-01-01T10:00:00.000Z",
    }),
  );
  return { ...base, fields_updated_at: { title: BASE }, ...overrides };
}

async function storedThenPushed(stored: ItemWire, pushed: ItemWire) {
  const repository = new InMemoryServerItemRepository();
  await repository.upsert(USER, [{ ...stored, server_updated_at: STORED_AT }]);
  const sync = createSyncService({ repository, now: () => new Date("2026-01-02T00:00:00.000Z") });
  const [merged] = await sync.push(USER, [pushed]);
  return merged!;
}

describe("server merge of a pushed item", () => {
  it("keeps the tags and pages read device B stored when device A pushes another edit", async () => {
    const fromB = row("book", {
      tags: ["poche", "à offrir"],
      pages_read: 120,
      fields_updated_at: { title: BASE, tags: FRESH, pages_read: FRESH },
    });
    const fromA = row("book", {
      tags: ["poche"],
      pages_read: 40,
      notes: "relu cet été",
      fields_updated_at: { title: BASE, tags: STALE, pages_read: STALE, notes: LATEST },
    });

    const merged = await storedThenPushed(fromB, fromA);

    expect(merged.tags).toEqual(["poche", "à offrir"]);
    expect(merged.pages_read).toBe(120);
    expect(merged.notes).toBe("relu cet été");
    expect(merged.fields_updated_at).toMatchObject({
      tags: FRESH,
      pages_read: FRESH,
      notes: LATEST,
    });
  });

  it("keeps the dates a recipe was cooked on both devices", async () => {
    const fromB = row("recipe", {
      cooked_dates: ["2026-01-01", "2026-01-04"],
      fields_updated_at: { title: BASE, cooked_dates: FRESH },
    });
    const fromA = row("recipe", {
      cooked_dates: ["2026-01-01", "2026-01-05"],
      fields_updated_at: { title: BASE, cooked_dates: LATEST },
    });

    const merged = await storedThenPushed(fromB, fromA);

    expect(merged.cooked_dates).toEqual(["2026-01-01", "2026-01-04", "2026-01-05"]);
    expect(merged.fields_updated_at.cooked_dates).toBe(LATEST);
  });

  it("takes a field the pushing device changed last", async () => {
    const stored = row("book", {
      tags: ["roman"],
      fields_updated_at: { title: BASE, tags: FRESH },
    });
    const pushed = row("book", {
      tags: ["polar"],
      fields_updated_at: { title: BASE, tags: LATEST },
    });

    const merged = await storedThenPushed(stored, pushed);

    expect(merged.tags).toEqual(["polar"]);
    expect(merged.fields_updated_at.tags).toBe(LATEST);
  });
});
