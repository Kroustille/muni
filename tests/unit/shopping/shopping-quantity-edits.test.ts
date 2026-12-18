import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createShoppingQuantityEdits } from "@/application/shopping/shopping-quantity-edits";
import { SHOPPING_QUANTITY_FIELDS, type Item } from "@/domain/item";
import { shoppingQuantityOf, shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { fixedNow, fixtureId } from "./fixtures";

/**
 * 025 T2538 (plan § Release 2 — application): the fiche's quantity edits. Each one is a single
 * write of the whole quantity group with one stamp (D3), read on the line as it is now, so two
 * quick taps both count.
 */

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) =>
  ({ hundredths, unit, note }) satisfies ShoppingQuantity;

function setup() {
  const repository = new InMemoryItemRepository();
  let ids = 500;
  let clock = fixedNow();
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => fixtureId((ids += 1)) },
    now: () => (clock += 1_000),
  });
  const edits = createShoppingQuantityEdits({
    items,
    listShopping: () => repository.query({ type: "shopping", includeDeleted: true }),
  });
  const line = (title: string, quantity: ShoppingQuantity | null = null) =>
    items.createItem("shopping", title, quantity ? shoppingQuantityPatch(quantity) : {});
  return { repository, items, edits, line };
}

function expectOneGroupStamp(before: Item, after: Item): void {
  const stamps = SHOPPING_QUANTITY_FIELDS.map((field) => after.fieldsUpdatedAt[field]);
  expect(stamps[0]).toBeDefined();
  expect(new Set(stamps).size).toBe(1);
  expect(stamps[0]).not.toBe(before.fieldsUpdatedAt.quantityHundredths);
}

describe("setShoppingQuantity", () => {
  it("writes the whole group with one stamp", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    const item = await edits.setShoppingQuantity(lait.id, q(150, "cl", "bio"));
    expect(shoppingQuantityOf(item)).toEqual(q(150, "cl", "bio"));
    expect(item.quantity).toBe("1,5\u00a0cl · bio");
    expectOneGroupStamp(lait, item);
  });

  it("writes nothing when the quantity is the same", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    const item = await edits.setShoppingQuantity(lait.id, q(200, "l"));
    expect(item.fieldsUpdatedAt).toEqual(lait.fieldsUpdatedAt);
  });

  it("refuses an item that is not a shopping line", async () => {
    const { edits, items } = setup();
    const book = await items.createItem("book", "Dune");
    await expect(edits.setShoppingQuantity(book.id, q(200))).rejects.toThrow();
    await expect(edits.setShoppingQuantity(fixtureId(999), q(200))).rejects.toThrow();
  });
});

describe("stepShoppingQuantity", () => {
  it("steps by the unit and keeps the précision (FR-009)", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l", "demi-écrémé"));
    const item = await edits.stepShoppingQuantity(lait.id, 1);
    expect(shoppingQuantityOf(item!)).toEqual(q(250, "l", "demi-écrémé"));
    expectOneGroupStamp(lait, item!);
  });

  it("counts two quick taps on the line as it is after the first", async () => {
    const { edits, line } = setup();
    const farine = await line("Farine", q(50000, "g"));
    const [, second] = await Promise.all([
      edits.stepShoppingQuantity(farine.id, 1),
      edits.stepShoppingQuantity(farine.id, 1),
    ]);
    expect(shoppingQuantityOf(second!)).toEqual(q(70000, "g"));
  });

  it("steps from lot to lot on a lot product", async () => {
    const { edits, line } = setup();
    const oeufs = await line("Œufs", q(700));
    expect(shoppingQuantityOf((await edits.stepShoppingQuantity(oeufs.id, 1))!)).toEqual(q(1200));
    expect(shoppingQuantityOf((await edits.stepShoppingQuantity(oeufs.id, -1))!)).toEqual(q(600));
  });

  it("returns null and writes nothing where the button is disabled (US4-3)", async () => {
    const { edits, line, items } = setup();
    const lait = await line("Lait", q(50, "l"));
    expect(await edits.stepShoppingQuantity(lait.id, -1)).toBeNull();
    expect((await items.getItem(lait.id))!.fieldsUpdatedAt).toEqual(lait.fieldsUpdatedAt);
  });

  it("goes from the default to 2", async () => {
    const { edits, line } = setup();
    const bueno = await line("Kinder Bueno");
    expect(shoppingQuantityOf((await edits.stepShoppingQuantity(bueno.id, 1))!)).toEqual(q(200));
  });
});

describe("setShoppingUnit", () => {
  it("keeps the number, with no conversion (FR-005)", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l", "bio"));
    const item = await edits.setShoppingUnit(lait.id, "cl");
    expect(shoppingQuantityOf(item)).toEqual(q(200, "cl", "bio"));
    expectOneGroupStamp(lait, item);
  });

  it("from the default makes 1 of that unit", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait");
    expect(shoppingQuantityOf(await edits.setShoppingUnit(lait.id, "l"))).toEqual(q(100, "l"));
  });
});

describe("setShoppingNumber", () => {
  it("reads « 1,5 » and « 1.5 » and keeps the unit", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    for (const text of ["1,5", "1.5"]) {
      const result = await edits.setShoppingNumber(lait.id, text);
      expect(result.ok).toBe(true);
      if (result.ok) expect(shoppingQuantityOf(result.item)).toEqual(q(150, "l"));
    }
  });

  it("writes one group stamp", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    const result = await edits.setShoppingNumber(lait.id, "3");
    if (!result.ok) throw new Error("refused");
    expectOneGroupStamp(lait, result.item);
  });

  it("an empty field is the default, the précision kept (US4-2)", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l", "bio"));
    const result = await edits.setShoppingNumber(lait.id, "  ");
    if (!result.ok) throw new Error("refused");
    expect(shoppingQuantityOf(result.item)).toEqual(q(100, "piece", "bio"));
    expect(result.item).toMatchObject({ quantityHundredths: null, quantityUnit: null });
  });

  it.each([
    ["abc", "invalid"],
    ["1/2", "invalid"],
    ["10 000", "range"],
    ["0", "range"],
    ["1,555", "decimals"],
  ] as const)("refuses « %s » (%s) and keeps the quantity (US4-5)", async (text, reason) => {
    const { edits, line, items } = setup();
    const lait = await line("Lait", q(200, "l"));
    expect(await edits.setShoppingNumber(lait.id, text)).toEqual({ ok: false, reason });
    expect(shoppingQuantityOf((await items.getItem(lait.id))!)).toEqual(q(200, "l"));
  });
});

describe("setShoppingPrecision", () => {
  it("trims it and writes the group with one stamp", async () => {
    const { edits, line } = setup();
    const pommes = await line("Pommes", q(200, "kg"));
    const result = await edits.setShoppingPrecision(pommes.id, "  bio  ");
    if (!result.ok) throw new Error("refused");
    expect(shoppingQuantityOf(result.item)).toEqual(q(200, "kg", "bio"));
    expect(result.item.quantity).toBe("2\u00a0kg · bio");
    expectOneGroupStamp(pommes, result.item);
  });

  it("a blank one clears it", async () => {
    const { edits, line } = setup();
    const pommes = await line("Pommes", q(200, "kg", "bio"));
    const result = await edits.setShoppingPrecision(pommes.id, " ");
    if (!result.ok) throw new Error("refused");
    expect(shoppingQuantityOf(result.item)).toEqual(q(200, "kg"));
  });

  it("refuses more than 80 characters and keeps the stored one", async () => {
    const { edits, line, items } = setup();
    const pommes = await line("Pommes", q(200, "kg", "bio"));
    expect(await edits.setShoppingPrecision(pommes.id, "x".repeat(81))).toEqual({
      ok: false,
      reason: "tooLong",
    });
    expect(shoppingQuantityOf((await items.getItem(pommes.id))!).note).toBe("bio");
    expect((await edits.setShoppingPrecision(pommes.id, "x".repeat(80))).ok).toBe(true);
  });

  it("keeps an unchanged pre-025 précision longer than 80 characters (D10)", async () => {
    const { edits, items } = setup();
    const long =
      "à prendre chez le primeur du marché couvert, pas au supermarché, sauf s'il pleut fort";
    expect(long.length).toBeGreaterThan(80);
    const line = await items.createItem("shopping", "Tomates", { quantity: long });
    const result = await edits.setShoppingPrecision(line.id, long);
    expect(result).toEqual({ ok: true, item: line });
  });
});

describe("unitChoiceFor", () => {
  it("puts the product's family forward, with its lot", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    expect(await edits.unitChoiceFor(lait)).toEqual({
      putForward: ["l", "cl", "ml"],
      others: ["piece", "g", "kg"],
      lot: null,
    });
    const oeufs = await line("Œufs", q(700));
    expect((await edits.unitChoiceFor(oeufs)).lot).toBe(6);
  });

  it("puts the unit another line of that name last used first, deleted lines included", async () => {
    const { edits, line, items } = setup();
    const old = await line("Lait", q(50, "cl"));
    await items.deleteItem(old.id);
    const lait = await line("lait");
    const choice = await edits.unitChoiceFor(lait);
    expect(choice.putForward[0]).toBe("cl");
    expect(choice.putForward).toContain("piece");
  });

  it("leaves the line itself out, so its own chips stay where they are", async () => {
    const { edits, line } = setup();
    const lait = await line("Lait", q(200, "cl"));
    expect((await edits.unitChoiceFor(lait)).putForward).toEqual(["l", "cl", "ml"]);
  });
});
