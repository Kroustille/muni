import { beforeEach, describe, expect, it } from "vitest";

import { createItemUseCases, type ItemUseCases } from "@/application/items";
import { recordRecipeCooked } from "@/application/recipes/record-cooked";
import { compareHlc } from "@/domain/clock";
import { itemToWire, type Item, type ItemWire } from "@/domain/item";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/**
 * A cook is stamped by the device's hybrid logical clock, like every other write: it is ordered
 * after what the device already received, so a sync answer never takes it for an older change.
 */

const T0 = Date.parse("2026-01-01T10:00:00.000Z");
const SERVED_AT = "2026-01-01T10:00:05.000Z";
const FROM_B = (ms: number) => `${T0 + ms}-0-device-b`;

let repository: InMemoryItemRepository;
let items: ItemUseCases;
let clock: number;
let counter: number;

beforeEach(async () => {
  repository = new InMemoryItemRepository();
  await repository.meta.set("deviceId", "device-a");
  clock = T0;
  counter = 0;
  items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => clock,
  });
});

/** A recipe synced from the server, as device B last wrote it. */
async function syncedRecipe(fromB: Partial<ItemWire> = {}): Promise<Item> {
  const recipe = await items.createRecipe("Ratatouille");
  await repository.clearOutbox([recipe.id]);
  await items.applyRemote([remoteRow(recipe, fromB)]);
  await repository.clearOutbox([recipe.id]);
  return (await repository.get(recipe.id))!;
}

function remoteRow(recipe: Item, fromB: Partial<ItemWire>): ItemWire {
  const wire = itemToWire(recipe, SERVED_AT);
  return {
    ...wire,
    ...fromB,
    fields_updated_at: { ...wire.fields_updated_at, ...fromB.fields_updated_at },
  };
}

describe("recordRecipeCooked and the device clock", () => {
  it("stamps the cook with the device's clock", async () => {
    const recipe = await items.createRecipe("Ratatouille");
    clock = T0 + 60_000;

    const result = await recordRecipeCooked(items, { itemId: recipe.id, cookedOn: "2026-01-01" });

    expect(result.ok && result.item.fieldsUpdatedAt.cookedDates).toBe(`${T0 + 60_000}-0-device-a`);
    expect(await repository.outbox()).toEqual([recipe.id]);
  });

  it("orders a cook after an edit received from a device whose clock runs ahead", async () => {
    const recipe = await syncedRecipe({
      notes: "Plus d'ail",
      fields_updated_at: { notes: FROM_B(600_000) },
    });
    clock = T0 + 60_000;

    const result = await recordRecipeCooked(items, { itemId: recipe.id, cookedOn: "2026-01-01" });

    const cookedAt = result.ok ? result.item.fieldsUpdatedAt.cookedDates : undefined;
    expect(compareHlc(cookedAt!, FROM_B(600_000))).toBeGreaterThan(0);
  });

  it("keeps a cook made here when another device's edit is pulled before it is pushed", async () => {
    const recipe = await syncedRecipe({
      cooked_dates: ["2026-01-01"],
      fields_updated_at: { cooked_dates: FROM_B(5_000) },
    });
    clock = T0 + 60_000;
    await recordRecipeCooked(items, { itemId: recipe.id, cookedOn: "2026-01-02" });

    await items.applyRemote([
      remoteRow(recipe, {
        cooked_dates: ["2026-01-01"],
        notes: "Plus d'ail",
        fields_updated_at: { cooked_dates: FROM_B(5_000), notes: FROM_B(30_000) },
      }),
    ]);

    const stored = await repository.get(recipe.id);
    expect(stored?.cookedDates).toEqual(["2026-01-01", "2026-01-02"]);
    expect(stored?.notes).toBe("Plus d'ail");
    expect(await repository.outbox()).toEqual([recipe.id]);
  });

  it("keeps a cook not pushed yet when a pulled row carries a later cook from another device", async () => {
    const recipe = await syncedRecipe();
    clock = T0 + 60_000;
    await recordRecipeCooked(items, { itemId: recipe.id, cookedOn: "2026-01-02" });

    // Device B cooked afterwards, without having seen this cook: its stamp is the later one.
    await items.applyRemote([
      remoteRow(recipe, {
        cooked_dates: ["2026-01-03"],
        fields_updated_at: { cooked_dates: FROM_B(90_000) },
      }),
    ]);

    expect((await repository.get(recipe.id))?.cookedDates).toEqual(["2026-01-02", "2026-01-03"]);
    expect(await repository.outbox()).toEqual([recipe.id]);
  });
});
