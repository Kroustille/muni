import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createShoppingUnitChoices } from "@/application/shopping/shopping-unit-choices";
import { shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { fixedNow, fixtureId } from "./fixtures";

/** 025 T2538: the unit chips of a line's page. Its edits are in `direct-edit/shopping-edits`. */

const q = (hundredths: number, unit: QuantityUnit = "piece") =>
  ({ hundredths, unit, note: null }) satisfies ShoppingQuantity;

function setup() {
  const repository = new InMemoryItemRepository();
  let ids = 500;
  let clock = fixedNow();
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => fixtureId((ids += 1)) },
    now: () => (clock += 1_000),
  });
  const choices = createShoppingUnitChoices({
    listShopping: () => repository.query({ type: "shopping", includeDeleted: true }),
  });
  const line = (title: string, quantity: ShoppingQuantity | null = null) =>
    items.createItem("shopping", title, quantity ? shoppingQuantityPatch(quantity) : {});
  return { items, choices, line };
}

describe("unitChoiceFor", () => {
  it("puts the product's family forward, with its lot", async () => {
    const { choices, line } = setup();
    const lait = await line("Lait", q(200, "l"));
    expect(await choices.unitChoiceFor(lait)).toEqual({
      putForward: ["l", "cl", "ml"],
      others: ["piece", "g", "kg"],
      lot: null,
    });
    const oeufs = await line("Œufs", q(700));
    expect((await choices.unitChoiceFor(oeufs)).lot).toBe(6);
  });

  it("puts the unit another line of that name last used first, deleted lines included", async () => {
    const { choices, line, items } = setup();
    const old = await line("Lait", q(50, "cl"));
    await items.deleteItem(old.id);
    const lait = await line("lait");
    const choice = await choices.unitChoiceFor(lait);
    expect(choice.putForward[0]).toBe("cl");
    expect(choice.putForward).toContain("piece");
  });

  it("leaves the line itself out, so its own chips stay where they are", async () => {
    const { choices, line } = setup();
    const lait = await line("Lait", q(200, "cl"));
    expect((await choices.unitChoiceFor(lait)).putForward).toEqual(["l", "cl", "ml"]);
  });
});
