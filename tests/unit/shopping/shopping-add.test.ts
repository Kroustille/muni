import { describe, expect, it } from "vitest";

import { createItemUseCases, type ItemUseCases } from "@/application/items";
import {
  createShoppingAdd,
  previewShoppingAdd,
  type ShoppingAddContext,
} from "@/application/shopping/shopping-add";
import { shoppingAddContextOf, toShoppingLine } from "@/application/shopping/shopping-lines";
import { SHOPPING_QUANTITY_FIELDS, type Item } from "@/domain/item";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import { productNameKey } from "@/domain/shopping/product-name";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import {
  CHECKED_LINE,
  DELETED_LINE,
  fixedNow,
  fixtureId,
  LEGACY_ONLY_LINE,
  STRUCTURED_LINE,
} from "./fixtures";

/**
 * 025 T2530: the add path's application (US1, US3). The use cases run on the real item use cases
 * over the in-memory repository, so the group stamps (D3) and the decision on fresh data are
 * those of the app.
 */

const q = (
  hundredths: number,
  unit: QuantityUnit,
  note: string | null = null,
): ShoppingQuantity => ({
  hundredths,
  unit,
  note,
});

function setup(seed: readonly Item[] = []) {
  const repository = new InMemoryItemRepository();
  for (const item of seed) void repository.put(item, { enqueue: false });
  let ids = 500;
  let clock = fixedNow();
  const useCases = createItemUseCases({
    repository,
    idGenerator: { newId: () => fixtureId((ids += 1)) },
    now: () => (clock += 1_000),
  });
  const writes: string[] = [];
  const items: Pick<ItemUseCases, "createItem" | "updateItem"> = {
    createItem: (...args) => {
      writes.push("create");
      return useCases.createItem(...args);
    },
    updateItem: (...args) => {
      writes.push("update");
      return useCases.updateItem(...args);
    },
  };
  let reads = 0;
  const shoppingAdd = createShoppingAdd({
    items,
    listShopping: () => {
      reads += 1;
      return repository.query({ type: "shopping", includeDeleted: true });
    },
    subscribe: (listener) => repository.subscribe(listener),
  });
  return { repository, shoppingAdd, writes, reads: () => reads };
}

function expectOneGroupStamp(item: Item): void {
  const stamps = SHOPPING_QUANTITY_FIELDS.map((field) => item.fieldsUpdatedAt[field]);
  expect(stamps[0]).toBeDefined();
  expect(new Set(stamps).size).toBe(1);
}

const EMPTY: ShoppingAddContext = { lines: [], memory: new Map() };

describe("toShoppingLine", () => {
  it("reads the quantity by D5 and the checked stamp", () => {
    expect(toShoppingLine(CHECKED_LINE.item)).toEqual({
      id: CHECKED_LINE.item.id,
      name: "Beurre",
      checked: true,
      createdAt: CHECKED_LINE.item.createdAt,
      checkedStamp: CHECKED_LINE.item.fieldsUpdatedAt.checked,
      quantity: CHECKED_LINE.expected,
    });
    expect(toShoppingLine(LEGACY_ONLY_LINE.item).quantity).toEqual(LEGACY_ONLY_LINE.expected);
  });
});

describe("loadShoppingAddContext", () => {
  it("keeps live lines only, and lets deleted items feed the remembered unit", async () => {
    const { shoppingAdd } = setup([STRUCTURED_LINE.item, CHECKED_LINE.item, DELETED_LINE.item]);
    const ctx = await shoppingAdd.loadShoppingAddContext();
    expect(ctx.lines.map((line) => line.name).sort()).toEqual(["Beurre", "Lait"]);
    expect(ctx.memory.get(productNameKey("Lait d'avoine"))).toBe("l");
    expect(ctx.memory.get(productNameKey("lait"))).toBe("l");
    expect(ctx.memory.get(productNameKey("beurre"))).toBe("g");
  });

  it("ignores items of other types", () => {
    const book = { ...STRUCTURED_LINE.item, id: fixtureId(90), type: "book" } as Item;
    expect(shoppingAddContextOf([book]).lines).toEqual([]);
  });

  it("is cached until an item write", async () => {
    const { shoppingAdd, reads } = setup([STRUCTURED_LINE.item]);
    await shoppingAdd.loadShoppingAddContext();
    await shoppingAdd.loadShoppingAddContext();
    expect(reads()).toBe(1);
    await shoppingAdd.addShoppingProduct({ name: "Pain", quantity: q(100, "piece") });
    const ctx = await shoppingAdd.loadShoppingAddContext();
    expect(ctx.lines.map((line) => line.name)).toContain("Pain");
  });
});

describe("previewShoppingAdd", () => {
  it("reads the typed text, synchronously", () => {
    const preview = previewShoppingAdd(EMPTY, "2 kg pommes");
    expect(preview).toMatchObject({
      name: "pommes",
      quantity: q(200, "kg"),
      read: true,
      lot: null,
    });
    expect(preview.units.putForward).toEqual(["kg", "g"]);
    expect(preview.decision).toEqual({ kind: "create" });
  });

  it("keeps a number that is not a quantity in the name", () => {
    expect(previewShoppingAdd(EMPTY, "Pastis 51")).toMatchObject({
      name: "Pastis 51",
      quantity: q(100, "piece"),
      read: false,
    });
  });

  it("shows the pinned quantity instead of the reading", () => {
    const preview = previewShoppingAdd(EMPTY, "lait x2", q(200, "l"));
    expect(preview.quantity).toEqual(q(200, "l"));
    expect(preview.name).toBe("lait");
  });

  it("puts the family's units forward, the typed unit too, and the lot of eggs", () => {
    expect(previewShoppingAdd(EMPTY, "lait x2").units.putForward).toEqual([
      "l",
      "cl",
      "ml",
      "piece",
    ]);
    expect(previewShoppingAdd(EMPTY, "lait").units).toEqual({
      putForward: ["l", "cl", "ml"],
      others: ["piece", "g", "kg"],
    });
    expect(previewShoppingAdd(EMPTY, "truc").units.putForward).toEqual([
      "piece",
      "g",
      "kg",
      "ml",
      "cl",
      "l",
    ]);
    expect(previewShoppingAdd(EMPTY, "6 œufs").lot).toBe(6);
  });

  it("puts the remembered unit first", () => {
    const ctx: ShoppingAddContext = {
      lines: [],
      memory: new Map([[productNameKey("truc"), "cl"]]),
    };
    expect(previewShoppingAdd(ctx, "Trucs").units.putForward[0]).toBe("cl");
  });

  it("tells a merge or a revive before the add", () => {
    const ctx = shoppingAddContextOf([STRUCTURED_LINE.item, CHECKED_LINE.item]);
    expect(previewShoppingAdd(ctx, "lait 1 L").decision).toMatchObject({
      kind: "merge",
      next: q(300, "l"),
    });
    expect(previewShoppingAdd(ctx, "beurre").decision).toMatchObject({
      kind: "revive",
      next: q(100, "piece"),
    });
    expect(previewShoppingAdd(ctx, "lait d'avoine").decision).toEqual({ kind: "create" });
  });
});

describe("addShoppingProduct", () => {
  it("creates a line with its quantity in one write, with one group stamp", async () => {
    const { shoppingAdd, writes } = setup();
    const result = await shoppingAdd.addShoppingProduct({ name: "pommes", quantity: q(200, "kg") });
    expect(writes).toEqual(["create"]);
    expect(result.outcome).toBe("created");
    expect(result.undo).toBeNull();
    expect(result.total).toEqual(q(200, "kg"));
    expect(result.item.title).toBe("pommes");
    expect(shoppingQuantityOf(result.item)).toEqual(q(200, "kg"));
    expectOneGroupStamp(result.item);
  });

  it("creates a line at the default without stamping the group", async () => {
    const { shoppingAdd } = setup();
    const result = await shoppingAdd.addShoppingProduct({
      name: "Kinder Bueno",
      quantity: q(100, "piece"),
    });
    expect(result.item.quantity).toBeNull();
    expect(result.item.fieldsUpdatedAt.quantityHundredths).toBeUndefined();
  });

  it("merges into the unchecked line in one write, with one group stamp", async () => {
    const { shoppingAdd, writes } = setup([STRUCTURED_LINE.item]);
    const result = await shoppingAdd.addShoppingProduct({ name: "lait", quantity: q(100, "l") });
    expect(writes).toEqual(["update"]);
    expect(result.outcome).toBe("merged");
    expect(result.item.id).toBe(STRUCTURED_LINE.item.id);
    expect(result.total).toEqual(q(300, "l"));
    expect(shoppingQuantityOf(result.item)).toEqual(q(300, "l"));
    expect(result.item.quantity).toBe("3\u00a0L");
    expectOneGroupStamp(result.item);
    expect(result.undo).toEqual({
      itemId: STRUCTURED_LINE.item.id,
      checked: false,
      quantity: q(200, "l"),
    });
  });

  it("revives the checked line in one write: unchecked, with the add's quantity", async () => {
    const { shoppingAdd, writes } = setup([CHECKED_LINE.item]);
    const result = await shoppingAdd.addShoppingProduct({
      name: "beurre",
      quantity: q(50_000, "g"),
    });
    expect(writes).toEqual(["update"]);
    expect(result.outcome).toBe("revived");
    expect(result.item.checked).toBe(false);
    expect(shoppingQuantityOf(result.item)).toEqual(q(50_000, "g"));
    expectOneGroupStamp(result.item);
    expect(result.item.fieldsUpdatedAt.checked).toBe(result.item.fieldsUpdatedAt.quantity);
    expect(result.undo).toEqual({
      itemId: CHECKED_LINE.item.id,
      checked: true,
      quantity: q(25_000, "g"),
    });
  });

  it("decides on fresh data: two adds in a row merge", async () => {
    const { shoppingAdd, repository } = setup();
    const [first, second] = await Promise.all([
      shoppingAdd.addShoppingProduct({ name: "Kinder Bueno", quantity: q(100, "piece") }),
      shoppingAdd.addShoppingProduct({ name: "kinder bueno", quantity: q(100, "piece") }),
    ]);
    expect(first.outcome).toBe("created");
    expect(second.outcome).toBe("merged");
    expect(second.total).toEqual(q(200, "piece"));
    const lines = await repository.query({ type: "shopping" });
    expect(lines).toHaveLength(1);
    expect(shoppingQuantityOf(lines[0]!)).toEqual(q(200, "piece"));
  });

  it("never merges another unit or a longer name", async () => {
    const { shoppingAdd, repository } = setup([LEGACY_ONLY_LINE.item, STRUCTURED_LINE.item]);
    expect(
      (await shoppingAdd.addShoppingProduct({ name: "farine", quantity: q(100, "kg") })).outcome,
    ).toBe("created");
    expect(
      (await shoppingAdd.addShoppingProduct({ name: "lait d'avoine", quantity: q(100, "piece") }))
        .outcome,
    ).toBe("created");
    expect(await repository.query({ type: "shopping" })).toHaveLength(4);
  });
});

describe("undoShoppingAdd", () => {
  it("restores the merged line's quantity exactly", async () => {
    const { shoppingAdd, repository } = setup([STRUCTURED_LINE.item]);
    const result = await shoppingAdd.addShoppingProduct({ name: "lait", quantity: q(100, "l") });
    await shoppingAdd.undoShoppingAdd(result.undo!);
    const line = await repository.get(STRUCTURED_LINE.item.id);
    expect(shoppingQuantityOf(line!)).toEqual(q(200, "l"));
    expect(line!.checked).toBe(false);
    expectOneGroupStamp(line!);
  });

  it("puts the revived line back in the Panier with its quantity", async () => {
    const { shoppingAdd, repository } = setup([CHECKED_LINE.item]);
    const result = await shoppingAdd.addShoppingProduct({
      name: "beurre",
      quantity: q(100, "piece"),
    });
    await shoppingAdd.undoShoppingAdd(result.undo!);
    const line = await repository.get(CHECKED_LINE.item.id);
    expect(line!.checked).toBe(true);
    expect(shoppingQuantityOf(line!)).toEqual(q(25_000, "g"));
  });

  it("restores a pre-025 line's quantity, read from its text", async () => {
    const { shoppingAdd, repository } = setup([LEGACY_ONLY_LINE.item]);
    const result = await shoppingAdd.addShoppingProduct({
      name: "farine",
      quantity: q(20_000, "g"),
    });
    expect(result.total).toEqual(q(70_000, "g"));
    await shoppingAdd.undoShoppingAdd(result.undo!);
    const line = await repository.get(LEGACY_ONLY_LINE.item.id);
    expect(shoppingQuantityOf(line!)).toEqual(q(50_000, "g"));
  });
});
