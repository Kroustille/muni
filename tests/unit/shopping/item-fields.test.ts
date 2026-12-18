import { describe, expect, it } from "vitest";

import {
  ITEM_TEXT_MAX_LENGTH,
  ITEM_TYPES,
  SHOPPING_QUANTITY_FIELDS,
  TYPE_SPECIFIC_FIELDS,
  itemToWire,
  itemWireSchema,
  newItem,
  readStoredItem,
  updateItem,
  wireToItem,
  withStoredItemDefaults,
  type Item,
  type ItemType,
} from "@/domain/item";
import { QUANTITY_MAX_HUNDREDTHS } from "@/domain/shopping/quantity";
import { QUANTITY_UNITS } from "@/domain/units";

import {
  fixtureId,
  groupStamps,
  shoppingItem,
  stampAt,
  STRUCTURED_WITH_NOTE_LINE,
} from "./fixtures";

/**
 * 025 T2520 (plan § Item fields): `quantityHundredths`, `quantityUnit` and `quantityNote` on
 * shopping items only, both-or-none for the number and the unit, omitted from the wire while
 * null, and read as null on rows stored or sent before 025.
 */

const QUANTITY_FIELDS = ["quantityHundredths", "quantityUnit", "quantityNote"] as const;
const VALUES = { quantityHundredths: 250, quantityUnit: "kg", quantityNote: "bio" } as const;
const WIRE_KEYS = ["quantity_hundredths", "quantity_unit", "quantity_note"] as const;
const CREATED_AT = "2026-12-01T12:00:00.000Z";

function itemOf(type: ItemType): Item {
  return newItem({
    id: fixtureId(100),
    type,
    title: "Titre",
    createdAt: CREATED_AT,
    ...(type === "music_track" ? { artist: "Un groupe" } : {}),
    ...(type === "idea" ? { notes: "Titre" } : {}),
  });
}

const line = (): Item => itemOf("shopping");

describe("shopping quantity fields on the item (T2520)", () => {
  it("are type-specific fields, and the group adds the legacy text", () => {
    for (const field of QUANTITY_FIELDS) expect(TYPE_SPECIFIC_FIELDS).toContain(field);
    expect(SHOPPING_QUANTITY_FIELDS).toEqual([...QUANTITY_FIELDS, "quantity"]);
  });

  it("are null on a new shopping line", () => {
    const item = line();
    for (const field of QUANTITY_FIELDS) expect(item[field]).toBeNull();
  });

  it("are accepted on shopping lines, through newItem and updateItem", () => {
    const created = newItem({
      id: fixtureId(101),
      type: "shopping",
      title: "Pommes",
      createdAt: CREATED_AT,
      quantity: "2,5\u00a0kg · bio",
      ...VALUES,
    });
    expect(created).toMatchObject(VALUES);
    expect(updateItem(line(), VALUES)).toMatchObject(VALUES);
  });

  it.each(QUANTITY_UNITS)("accepts the unit %s", (quantityUnit) => {
    expect(updateItem(line(), { quantityHundredths: 100, quantityUnit }).quantityUnit).toBe(
      quantityUnit,
    );
  });

  it.each(ITEM_TYPES.filter((type) => type !== "shopping"))("are refused on %s", (type) => {
    const item = itemOf(type);
    for (const field of QUANTITY_FIELDS) {
      expect(() => updateItem(item, { [field]: VALUES[field] })).toThrow(
        `${field} must be null for type ${type}`,
      );
    }
    for (const key of WIRE_KEYS) {
      const wire = { ...itemToWire(item), [key]: key === "quantity_hundredths" ? 200 : "g" };
      expect(itemWireSchema.safeParse(wire).success, key).toBe(false);
    }
  });

  it("refuses a number without a unit, and a unit without a number (both or none)", () => {
    expect(() => updateItem(line(), { quantityHundredths: 200 })).toThrow(
      "quantityHundredths and quantityUnit are both set or both null",
    );
    expect(() => updateItem(line(), { quantityUnit: "g" })).toThrow();
    const wire = itemToWire(line());
    expect(itemWireSchema.safeParse({ ...wire, quantity_hundredths: 200 }).success).toBe(false);
    expect(itemWireSchema.safeParse({ ...wire, quantity_unit: "g" }).success).toBe(false);
  });

  it("accepts a précision without a number (the default quantity, « 1 · bio »)", () => {
    expect(updateItem(line(), { quantityNote: "bio" }).quantityNote).toBe("bio");
  });

  it.each([0, -100, QUANTITY_MAX_HUNDREDTHS + 1, 12.5])("refuses the number %d", (hundredths) => {
    expect(() =>
      updateItem(line(), { quantityHundredths: hundredths, quantityUnit: "g" }),
    ).toThrow();
    const wire = { ...itemToWire(line()), quantity_hundredths: hundredths, quantity_unit: "g" };
    expect(itemWireSchema.safeParse(wire).success).toBe(false);
  });

  it.each([1, QUANTITY_MAX_HUNDREDTHS])("accepts the number %d", (hundredths) => {
    const item = updateItem(line(), { quantityHundredths: hundredths, quantityUnit: "g" });
    expect(item.quantityHundredths).toBe(hundredths);
  });

  it.each(["L", "kilo", "pièce", "", "lb"])("refuses the unit %j", (unit) => {
    expect(() =>
      updateItem(line(), { quantityHundredths: 100, quantityUnit: unit as never }),
    ).toThrow();
    const wire = { ...itemToWire(line()), quantity_hundredths: 100, quantity_unit: unit };
    expect(itemWireSchema.safeParse(wire).success).toBe(false);
  });

  it("trims the précision and refuses a blank one", () => {
    expect(updateItem(line(), { quantityNote: "  bio  " }).quantityNote).toBe("bio");
    expect(() => updateItem(line(), { quantityNote: "   " })).toThrow();
    expect(itemWireSchema.safeParse({ ...itemToWire(line()), quantity_note: "" }).success).toBe(
      false,
    );
  });

  it("stores a précision up to the item text cap (a long pre-025 text is kept, D10)", () => {
    const long = "x".repeat(ITEM_TEXT_MAX_LENGTH);
    expect(updateItem(line(), { quantityNote: long }).quantityNote).toBe(long);
    expect(() => updateItem(line(), { quantityNote: `${long}x` })).toThrow();
  });
});

describe("shopping quantity fields on the wire", () => {
  it("are omitted while null", () => {
    const wire = itemToWire(line());
    for (const key of WIRE_KEYS) expect(wire).not.toHaveProperty(key);
    expect(itemWireSchema.parse(wire)).toEqual(wire);
  });

  it("round trip with their stamps", () => {
    const item = STRUCTURED_WITH_NOTE_LINE.item;
    const wire = itemToWire(item);
    expect(wire).toMatchObject({
      quantity_hundredths: 200,
      quantity_unit: "kg",
      quantity_note: "bio",
      quantity: "2\u00a0kg · bio",
    });
    expect(Object.keys(wire.fields_updated_at)).toEqual(
      expect.arrayContaining([...WIRE_KEYS, "quantity"]),
    );
    expect(itemWireSchema.parse(wire)).toEqual(wire);
    expect(wireToItem(wire)).toEqual(item);
  });

  it("leaves out only the null ones", () => {
    const item = shoppingItem({
      id: fixtureId(102),
      title: "Œufs",
      quantity: "1 · bio",
      structured: { quantityNote: "bio" },
      fieldsUpdatedAt: groupStamps(stampAt(10)),
    });
    const wire = itemToWire(item);
    expect(wire).toMatchObject({ quantity_note: "bio" });
    expect(wire).not.toHaveProperty("quantity_hundredths");
    expect(wire).not.toHaveProperty("quantity_unit");
    expect(wireToItem(wire)).toEqual(item);
  });

  it("read as null from a row without the keys (a server or a device before 025)", () => {
    const wire = itemToWire(line());
    const item = wireToItem({ ...wire, quantity: "500 g" });
    for (const field of QUANTITY_FIELDS) expect(item[field]).toBeNull();
    expect(item.quantity).toBe("500 g");
  });
});

describe("a shopping line stored before 025", () => {
  function storedBefore025(): Item {
    const old: Record<string, unknown> = { ...line(), quantity: "2 paquets" };
    for (const field of QUANTITY_FIELDS) delete old[field];
    return old as Item;
  }

  it("reads the three fields as null", () => {
    for (const read of [
      withStoredItemDefaults(storedBefore025()),
      readStoredItem(storedBefore025()),
    ]) {
      for (const field of QUANTITY_FIELDS) expect(read[field]).toBeNull();
      expect(read.quantity).toBe("2 paquets");
    }
  });

  it("leaves a complete row as it is", () => {
    const item = line();
    expect(withStoredItemDefaults(item)).toBe(item);
  });

  it("can be edited", () => {
    const read = readStoredItem(storedBefore025());
    expect(updateItem(read, { checked: true }).checked).toBe(true);
  });
});
