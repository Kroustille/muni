import { beforeEach, describe, expect, it } from "vitest";

import { recoverUnfinishedTexts } from "@/application/direct-edit/recover-unfinished";
import {
  precisionEdit,
  quantityNumberEdit,
  quantityStepEdit,
  quantityUnitEdit,
} from "@/application/direct-edit/shopping-edits";
import { textFingerprint, TEXT_RULES } from "@/application/direct-edit/text-rules";
import { createTextSession } from "@/application/direct-edit/text-session";
import type { FieldEdit } from "@/application/direct-edit/types";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import { itemEdit } from "@/application/direct-edit/work-edits";
import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { itemToShoppingValues, shoppingValuesToPatch } from "@/components/items/item-detail-shared";
import type { ShoppingFieldValues } from "@/components/fields/shopping-fields";
import { SHOPPING_QUANTITY_FIELDS, type Item } from "@/domain/item";
import { shoppingQuantityOf, shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import { editWorld } from "./fixtures";

/**
 * 028 T2873: a shopping line edited where it is read. Number, unit and précision are one group with
 * one stamp (025 FR-030), and so is their « Annuler ».
 */

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) =>
  ({ hundredths, unit, note }) satisfies ShoppingQuantity;

let world: ReturnType<typeof editWorld>;
beforeEach(() => {
  world = editWorld();
});

const line = (title: string, quantity: ShoppingQuantity | null = null) =>
  world.items.createItem("shopping", title, quantity ? shoppingQuantityPatch(quantity) : {});
/** As a build before 025 wrote it: the text alone is stamped. */
async function legacyLine(title: string, quantity: string): Promise<Item> {
  const created = await world.items.createItem("shopping", title);
  const stored: Item = {
    ...created,
    quantity,
    fieldsUpdatedAt: {
      title: created.fieldsUpdatedAt.title!,
      quantity: created.fieldsUpdatedAt.title!,
    },
  };
  await world.repository.put(stored, { enqueue: false });
  return stored;
}
const read = async (id: string) => (await world.items.getItem(id))!;
const quantityOf = async (id: string) => shoppingQuantityOf(await read(id));

function editOf(edit: FieldEdit | { error: string }): FieldEdit {
  if ("error" in edit) throw new Error(edit.error);
  return edit;
}
const apply = (edit: FieldEdit | { error: string }) => world.edits.apply(editOf(edit));

async function expectOneNewStamp(before: Item): Promise<void> {
  const after = await read(before.id);
  const stamps = SHOPPING_QUANTITY_FIELDS.map((field) => after.fieldsUpdatedAt[field]);
  expect(stamps[0]).toBeDefined();
  expect(new Set(stamps).size).toBe(1);
  expect(stamps[0]).not.toBe(before.fieldsUpdatedAt.quantityHundredths);
}

describe("the row the form stored (SC-010)", () => {
  const cases: {
    name: string;
    from: ShoppingQuantity | null;
    typed: Partial<ShoppingFieldValues>;
    direct(id: string): FieldEdit | { error: string };
  }[] = [
    {
      name: "the name",
      from: q(200, "l"),
      typed: { title: " Lait 2 L " },
      direct: (id) => itemEdit(id, () => ({ title: "Lait 2 L" })),
    },
    {
      name: "the number",
      from: q(200, "l", "bio"),
      typed: { amount: "1,5" },
      direct: (id) => quantityNumberEdit(id, "1,5"),
    },
    {
      name: "the number emptied",
      from: q(200, "l", "bio"),
      typed: { amount: "1", unit: "piece" },
      direct: (id) => quantityNumberEdit(id, " "),
    },
    {
      name: "the unit",
      from: q(200, "l", "bio"),
      typed: { unit: "cl" },
      direct: (id) => quantityUnitEdit(id, "cl"),
    },
    {
      name: "a first unit",
      from: null,
      typed: { unit: "l" },
      direct: (id) => quantityUnitEdit(id, "l"),
    },
    {
      name: "a first précision",
      from: null,
      typed: { note: " bio " },
      direct: (id) => precisionEdit(id, "bio"),
    },
    {
      name: "the précision taken away",
      from: q(200, "l", "bio"),
      typed: { note: "" },
      direct: (id) => precisionEdit(id, null),
    },
  ];

  it.each(cases)("$name", async ({ from, typed, direct }) => {
    const byForm = await line("Lait", from);
    const byHand = await line("Lait", from);
    await world.items.updateItem(
      byForm.id,
      shoppingValuesToPatch({ ...itemToShoppingValues(byForm), ...typed }),
    );
    await apply(direct(byHand.id));
    const same = ({ id: _id, createdAt: _at, fieldsUpdatedAt: _stamps, ...row }: Item) => row;
    expect(same(await read(byHand.id))).toEqual(same(await read(byForm.id)));
  });
});

describe("quantity edits", () => {
  it("steps by the unit, keeps the précision, and stamps the group as one", async () => {
    const lait = await line("Lait", q(200, "l", "demi-écrémé"));
    await apply(quantityStepEdit(lait.id, 1));
    expect(await quantityOf(lait.id)).toEqual(q(250, "l", "demi-écrémé"));
    await expectOneNewStamp(lait);
  });

  it("counts two quick taps", async () => {
    const farine = await line("Farine", q(50000, "g"));
    await Promise.all([
      apply(quantityStepEdit(farine.id, 1)),
      apply(quantityStepEdit(farine.id, 1)),
    ]);
    expect(await quantityOf(farine.id)).toEqual(q(70000, "g"));
  });

  it("steps from lot to lot on a lot product", async () => {
    const oeufs = await line("Œufs", q(700));
    await apply(quantityStepEdit(oeufs.id, 1));
    expect(await quantityOf(oeufs.id)).toEqual(q(1200));
    await apply(quantityStepEdit(oeufs.id, -1));
    expect(await quantityOf(oeufs.id)).toEqual(q(600));
  });

  it("writes nothing where the button is disabled, nor for the same value (FR-005)", async () => {
    const lait = await line("Lait", q(50, "l"));
    expect(await apply(quantityStepEdit(lait.id, -1))).toBeNull();
    expect(await apply(quantityUnitEdit(lait.id, "l"))).toBeNull();
    expect(await apply(quantityNumberEdit(lait.id, "0.5"))).toBeNull();
    expect(await apply(precisionEdit(lait.id, null))).toBeNull();
    expect((await read(lait.id)).fieldsUpdatedAt).toEqual(lait.fieldsUpdatedAt);
  });

  it.each(["abc", "1/2", "10 000", "0", "1,555"])("refuses « %s »", (text) => {
    expect(quantityNumberEdit("id", text)).toEqual({ error: "number" });
  });

  it("a précision left by a tap on a unit chip is kept with it", async () => {
    const lait = await line("Lait", q(200, "l"));
    await Promise.all([
      apply(precisionEdit(lait.id, "bio")),
      apply(quantityUnitEdit(lait.id, "cl")),
      apply(quantityStepEdit(lait.id, 1)),
    ]);
    expect(await quantityOf(lait.id)).toMatchObject({ unit: "cl", note: "bio" });
  });
});

describe("« Annuler »", () => {
  it("puts the précision back, with one stamp, and keeps a step made since", async () => {
    const lait = await line("Lait", q(200, "l", "bio"));
    const applied = await apply(precisionEdit(lait.id, "entier"));
    await apply(quantityStepEdit(lait.id, 1));
    const between = await read(lait.id);
    await world.edits.undo(applied!.undo);
    expect(await quantityOf(lait.id)).toEqual(q(250, "l", "bio"));
    await expectOneNewStamp(between);
  });

  it.each([
    ["a number", (id: string) => quantityNumberEdit(id, "3")],
    ["a unit", (id: string) => quantityUnitEdit(id, "kg")],
    ["a précision", (id: string) => precisionEdit(id, "T65")],
  ])("of %s gives back the whole older text of a line", async (_name, edit) => {
    const farine = await legacyLine("Farine", "500 g bio");
    const before = shoppingQuantityOf(farine);
    expect(before).toEqual(q(50000, "g", "bio"));
    const applied = await apply(edit(farine.id));
    expect(await quantityOf(farine.id)).not.toEqual(before);
    await world.edits.undo(applied!.undo);
    expect(await quantityOf(farine.id)).toEqual(before);
  });

  it("of a number works on a line back to the default since", async () => {
    const farine = await line("Farine", q(50000, "g"));
    const applied = await apply(quantityNumberEdit(farine.id, "600"));
    await apply(quantityNumberEdit(farine.id, ""));
    await world.edits.undo(applied!.undo);
    expect(await quantityOf(farine.id)).toEqual(q(50000, "g"));
  });
});

describe("the précision of an older line", () => {
  const owner = (id: string) => ({ kind: "item" as const, id });

  it("is the text the field starts from: no « changé ailleurs »", async () => {
    const farine = await legacyLine("Farine", "500 g bio");
    expect(await world.edits.textOf({ owner: owner(farine.id), field: "quantityNote" })).toEqual({
      state: "live",
      text: "bio",
    });
    const session = createTextSession({
      ref: { owner: owner(farine.id), field: "quantityNote" },
      stored: "bio",
      rules: TEXT_RULES.item.quantityNote!,
      unfinished: { keep() {}, forget() {}, flush() {} } as unknown as UnfinishedTexts,
      save: (note) => world.edits.apply(precisionEdit(farine.id, note)),
    });
    session.type("bio, T65");
    expect(await session.leave()).toMatchObject({ kind: "saved", elsewhere: false });
    expect(await quantityOf(farine.id)).toEqual(q(50000, "g", "bio, T65"));
  });

  it("gets back the words a crash left", async () => {
    const farine = await legacyLine("Farine", "500 g bio");
    const copy: UnfinishedText = {
      owner: owner(farine.id),
      field: "quantityNote",
      tab: "closed",
      text: "bio, T65",
      from: textFingerprint("bio"),
      at: 1,
      refused: false,
    };
    const { saved, offered } = await recoverUnfinishedTexts({
      unfinished: { leftovers: async () => [copy], drop() {} } as unknown as UnfinishedTexts,
      edits: world.edits,
    });
    expect([saved.length, offered]).toEqual([1, []]);
    expect(await quantityOf(farine.id)).toEqual(q(50000, "g", "bio, T65"));
  });

  it("may be longer than 80 characters, until it is changed (025 D10)", async () => {
    const long = "à prendre chez le primeur du marché couvert, pas au supermarché, "
      .repeat(2)
      .trim();
    const tomates = await legacyLine("Tomates", long);
    expect(await quantityOf(tomates.id)).toEqual(q(100, "piece", long));
    const session = createTextSession({
      ref: { owner: owner(tomates.id), field: "quantityNote" },
      stored: long,
      rules: TEXT_RULES.item.quantityNote!,
      unfinished: { keep() {}, forget() {}, flush() {} } as unknown as UnfinishedTexts,
      save: (note) => world.edits.apply(precisionEdit(tomates.id, note)),
    });
    expect(await session.leave()).toEqual({ kind: "unchanged" });
    session.type(long.slice(0, 81));
    expect(await session.leave()).toMatchObject({ kind: "kept", reason: "too_long" });
    session.type(long.slice(0, 80));
    expect(await session.leave()).toMatchObject({ kind: "saved" });
  });
});
