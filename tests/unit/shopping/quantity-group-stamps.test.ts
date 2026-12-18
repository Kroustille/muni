import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { SHOPPING_QUANTITY_FIELDS, type Item } from "@/domain/item";
import { shoppingQuantityOf, shoppingQuantityPatch } from "@/domain/shopping/item-quantity";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { fixedNow, fixtureId } from "./fixtures";

/**
 * 025 T2520, plan D3: `quantityHundredths`, `quantityUnit`, `quantityNote` and the legacy
 * `quantity` are one group with one stamp. `items.ts` enforces it for every create and patch, so
 * concurrent edits win together (FR-030) whatever the caller passes.
 */

function setup() {
  const repository = new InMemoryItemRepository();
  let ids = 300;
  let clock = fixedNow();
  const useCases = createItemUseCases({
    repository,
    idGenerator: { newId: () => fixtureId((ids += 1)) },
    now: () => (clock += 1_000),
  });
  return { repository, useCases };
}

function groupStampsOf(item: Item): (string | undefined)[] {
  return SHOPPING_QUANTITY_FIELDS.map((field) => item.fieldsUpdatedAt[field]);
}

function expectOneGroupStamp(item: Item): string {
  const stamps = groupStampsOf(item);
  expect(stamps[0]).toBeDefined();
  expect(new Set(stamps)).toEqual(new Set([stamps[0]]));
  return stamps[0]!;
}

describe("createItem with a quantity (D3)", () => {
  it("stamps the four fields alike", async () => {
    const { useCases } = setup();
    const item = await useCases.createItem(
      "shopping",
      "Pommes",
      shoppingQuantityPatch({ hundredths: 200, unit: "kg", note: null }),
    );
    const stamp = expectOneGroupStamp(item);
    expect(item.fieldsUpdatedAt.title).toBe(stamp);
    expect(item).toMatchObject({
      quantityHundredths: 200,
      quantityUnit: "kg",
      quantity: "2\u00a0kg",
    });
  });

  it("stamps the four fields alike when only the précision is given", async () => {
    const { useCases } = setup();
    const item = await useCases.createItem("shopping", "Pain", { quantityNote: "complet" });
    expectOneGroupStamp(item);
    expect(item.quantity).toBe("1 · complet");
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 100, unit: "piece", note: "complet" });
  });

  it("stamps no group field without a quantity", async () => {
    const { useCases } = setup();
    for (const extra of [
      {},
      shoppingQuantityPatch({ hundredths: 100, unit: "piece", note: null }),
    ]) {
      const item = await useCases.createItem("shopping", "Kinder Bueno", extra);
      expect(groupStampsOf(item)).toEqual([undefined, undefined, undefined, undefined]);
      expect(item.fieldsUpdatedAt.title).toBeDefined();
    }
  });

  it("keeps a text-only create (a pre-025 caller) readable as one group", async () => {
    const { useCases } = setup();
    const item = await useCases.createItem("shopping", "Farine", { quantity: "500 g" });
    expectOneGroupStamp(item);
    expect(item).toMatchObject({
      quantityHundredths: 50_000,
      quantityUnit: "g",
      quantityNote: null,
      quantity: "500 g",
    });
  });
});

describe("updateItem touching the quantity (D3)", () => {
  async function structuredLine() {
    const context = setup();
    const item = await context.useCases.createItem(
      "shopping",
      "Lait",
      shoppingQuantityPatch({ hundredths: 200, unit: "l", note: "demi-écrémé" }),
    );
    return { ...context, item };
  }

  it("stamps the four alike when a form save changes only the unit", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(item.id, {
      title: item.title,
      quantityHundredths: 200,
      quantityUnit: "cl",
      quantityNote: "demi-écrémé",
      quantity: item.quantity,
    });
    const stamp = expectOneGroupStamp(saved);
    expect(stamp).not.toBe(item.fieldsUpdatedAt.quantityUnit);
    expect(saved.fieldsUpdatedAt.title).toBe(item.fieldsUpdatedAt.title);
    expect(saved).toMatchObject({ quantityUnit: "cl", quantity: "2\u00a0cl · demi-écrémé" });
    expect(shoppingQuantityOf(saved)).toEqual({ hundredths: 200, unit: "cl", note: "demi-écrémé" });
  });

  it("stamps the four alike when the patch names one field of the group", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(item.id, { quantityNote: null });
    expectOneGroupStamp(saved);
    expect(saved).toMatchObject({
      quantityHundredths: 200,
      quantityUnit: "l",
      quantityNote: null,
      quantity: "2\u00a0L",
    });
  });

  it("stamps the four alike with the patch from shoppingQuantityPatch", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(
      item.id,
      shoppingQuantityPatch({ hundredths: 300, unit: "l", note: "demi-écrémé" }),
    );
    expectOneGroupStamp(saved);
    expect(shoppingQuantityOf(saved).hundredths).toBe(300);
  });

  it("keeps a text-only edit (a pre-025 caller) in step with the structured fields", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(item.id, { quantity: "3 bouteilles" });
    expectOneGroupStamp(saved);
    expect(saved).toMatchObject({
      quantityHundredths: 300,
      quantityUnit: "piece",
      quantityNote: "bouteilles",
      quantity: "3 bouteilles",
    });
  });

  it("stamps no group field on a title-only patch", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(item.id, {
      title: "Lait d'avoine",
      quantityHundredths: 200,
      quantityUnit: "l",
      quantityNote: "demi-écrémé",
      quantity: item.quantity,
    });
    expect(groupStampsOf(saved)).toEqual(groupStampsOf(item));
    expect(saved.fieldsUpdatedAt.title).not.toBe(item.fieldsUpdatedAt.title);
  });

  it("stamps no group field when checking a line", async () => {
    const { useCases, item } = await structuredLine();
    const saved = await useCases.updateItem(item.id, { checked: true });
    expect(groupStampsOf(saved)).toEqual(groupStampsOf(item));
  });

  it("starts a pre-025 line's group from what D5 reads", async () => {
    const { repository, useCases } = setup();
    const created = await useCases.createItem("shopping", "Tomates");
    await repository.put(
      { ...created, quantity: "un peu", fieldsUpdatedAt: { ...created.fieldsUpdatedAt } },
      { enqueue: true },
    );
    const saved = await useCases.updateItem(created.id, {
      quantityHundredths: 50_000,
      quantityUnit: "g",
    });
    expectOneGroupStamp(saved);
    expect(saved).toMatchObject({ quantityNote: "un peu", quantity: "500\u00a0g · un peu" });
  });

  it("compares with the quantity the line holds, not field by field", async () => {
    const { repository, useCases } = setup();
    const created = await useCases.createItem("shopping", "Oranges");
    // 025 wrote 2 kg, then an older build wrote « 3 filets » later: D5 reads 3, « filets ».
    const olderText: Item = {
      ...created,
      ...shoppingQuantityPatch({ hundredths: 200, unit: "kg", note: null }),
      quantity: "3 filets",
      fieldsUpdatedAt: {
        ...created.fieldsUpdatedAt,
        quantityHundredths: "1797584400000-0-device-a",
        quantityUnit: "1797584400000-0-device-a",
        quantityNote: "1797584400000-0-device-a",
        quantity: "1797584500000-0-device-b",
      },
    };
    await repository.put(olderText, { enqueue: true });

    // A form showing what D5 reads, saved with a new title only: the group is left alone.
    const renamed = await useCases.updateItem(created.id, {
      title: "Oranges à jus",
      ...shoppingQuantityPatch({ hundredths: 300, unit: "piece", note: "filets" }),
    });
    expect(renamed.fieldsUpdatedAt.title).not.toBe(olderText.fieldsUpdatedAt.title);
    expect(groupStampsOf(renamed)).toEqual(groupStampsOf(olderText));
    expect(renamed.quantity).toBe("3 filets");

    // Choosing kg, the unit the stale fields already hold, is a change of the quantity read.
    const inKg = await useCases.updateItem(created.id, { quantityUnit: "kg" });
    expectOneGroupStamp(inKg);
    expect(shoppingQuantityOf(inKg)).toEqual({ hundredths: 300, unit: "kg", note: "filets" });
  });

  it("leaves the group alone when the text only changes its spelling", async () => {
    const { useCases } = setup();
    const item = await useCases.createItem("shopping", "Farine", { quantity: "500 g" });
    const saved = await useCases.updateItem(item.id, { title: "Farine T65", quantity: "500 G" });
    expect(groupStampsOf(saved)).toEqual(groupStampsOf(item));
    expect(saved.quantity).toBe("500 g");
  });
});
