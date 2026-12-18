import { describe, expect, it } from "vitest";

import { updateItem } from "@/domain/item";
import {
  shoppingQuantityOf,
  shoppingQuantityPatch,
  shoppingQuantityStamp,
} from "@/domain/shopping/item-quantity";
import { DEFAULT_QUANTITY, type ShoppingQuantity } from "@/domain/shopping/quantity";
import { readLegacyQuantity } from "@/domain/shopping/quantity-text";

import {
  DEFAULT_LINE,
  DEVICE_A,
  DEVICE_B,
  fixtureId,
  groupStamps,
  LEGACY_NEWER_LINE,
  LEGACY_ONLY_LINE,
  SHOPPING_FIXTURES,
  shoppingItem,
  stampAt,
  STRUCTURED_LINE,
} from "./fixtures";
import { PROPERTY_RUNS, randomInt, randomPick, seededRandom } from "./seeded-random";

/**
 * 025 T2520 (plan D5, D7, D4): which side of a shopping line holds its quantity, the stamp of that
 * side, and the patch every 025 write uses.
 */

describe("shoppingQuantityOf (D5)", () => {
  it.each(SHOPPING_FIXTURES.map((fixture) => [fixture.item.title, fixture] as const))(
    "reads « %s » as expected",
    (_title, { item, expected }) => {
      expect(shoppingQuantityOf(item)).toEqual(expected);
    },
  );

  it("reads the structured fields when the group was written last", () => {
    expect(shoppingQuantityOf(STRUCTURED_LINE.item)).toEqual({
      hundredths: 200,
      unit: "l",
      note: null,
    });
  });

  it("reads a pre-025 line from its text", () => {
    expect(shoppingQuantityOf(LEGACY_ONLY_LINE.item)).toEqual(readLegacyQuantity("500 g"));
  });

  it("reads an older build's later text as a whole (US5-3)", () => {
    expect(shoppingQuantityOf(LEGACY_NEWER_LINE.item)).toEqual({
      hundredths: 300,
      unit: "piece",
      note: "filets",
    });
  });

  it("reads the structured fields when both sides carry the same stamp", () => {
    const item = shoppingItem({
      id: fixtureId(200),
      title: "Riz",
      quantity: "something else",
      structured: { quantityHundredths: 100_000, quantityUnit: "g", quantityNote: null },
      fieldsUpdatedAt: groupStamps(stampAt(10)),
    });
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 100_000, unit: "g", note: null });
  });

  it("reads the default with a précision from a group written at the default", () => {
    const item = shoppingItem({
      id: fixtureId(201),
      title: "Pain",
      quantity: "1 · complet",
      structured: { quantityNote: "complet" },
      fieldsUpdatedAt: groupStamps(stampAt(10)),
    });
    expect(shoppingQuantityOf(item)).toEqual({ ...DEFAULT_QUANTITY, note: "complet" });
  });

  it("reads the text when the line has no stamps and no structured values", () => {
    const item = shoppingItem({ id: fixtureId(202), title: "Thé", quantity: "2 boîtes" });
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 200, unit: "piece", note: "boîtes" });
    expect(shoppingQuantityOf(DEFAULT_LINE.item)).toEqual(DEFAULT_QUANTITY);
  });

  it("reads the structured values of a line that has no stamps at all", () => {
    const item = shoppingItem({
      id: fixtureId(203),
      title: "Café",
      quantity: null,
      structured: { quantityHundredths: 25_000, quantityUnit: "g" },
    });
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 25_000, unit: "g", note: null });
  });

  it("reads the text when only the text is stamped", () => {
    const item = shoppingItem({
      id: fixtureId(204),
      title: "Lait",
      quantity: "6",
      structured: { quantityHundredths: 200, quantityUnit: "l" },
      fieldsUpdatedAt: { quantity: stampAt(10) },
    });
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 600, unit: "piece", note: null });
  });

  it("reads the structured fields when only the group is stamped", () => {
    const item = shoppingItem({
      id: fixtureId(205),
      title: "Lait",
      quantity: "6",
      structured: { quantityHundredths: 200, quantityUnit: "l" },
      fieldsUpdatedAt: { quantityHundredths: stampAt(10) },
    });
    expect(shoppingQuantityOf(item)).toEqual({ hundredths: 200, unit: "l", note: null });
  });
});

describe("shoppingQuantityStamp (D7)", () => {
  it("is the group stamp when D5 reads the structured fields", () => {
    expect(shoppingQuantityStamp(STRUCTURED_LINE.item)).toBe(stampAt(60, DEVICE_A));
  });

  it("is the text stamp when D5 reads the text", () => {
    expect(shoppingQuantityStamp(LEGACY_NEWER_LINE.item)).toBe(stampAt(30, DEVICE_B));
    expect(shoppingQuantityStamp(LEGACY_ONLY_LINE.item)).toBe(stampAt(100, DEVICE_B));
  });

  it("is undefined for a line never given a quantity", () => {
    expect(shoppingQuantityStamp(DEFAULT_LINE.item)).toBeUndefined();
  });
});

describe("shoppingQuantityPatch (D2, D4)", () => {
  it("writes the four fields with the legacy text in step", () => {
    expect(shoppingQuantityPatch({ hundredths: 150, unit: "l", note: "le moins cher" })).toEqual({
      quantityHundredths: 150,
      quantityUnit: "l",
      quantityNote: "le moins cher",
      quantity: "1,5\u00a0L · le moins cher",
    });
    expect(shoppingQuantityPatch({ hundredths: 300, unit: "piece", note: null })).toEqual({
      quantityHundredths: 300,
      quantityUnit: "piece",
      quantityNote: null,
      quantity: "3",
    });
  });

  it("writes the default as both null (D2)", () => {
    expect(shoppingQuantityPatch(DEFAULT_QUANTITY)).toEqual({
      quantityHundredths: null,
      quantityUnit: null,
      quantityNote: null,
      quantity: null,
    });
    expect(shoppingQuantityPatch({ ...DEFAULT_QUANTITY, note: "bio" })).toEqual({
      quantityHundredths: null,
      quantityUnit: null,
      quantityNote: "bio",
      quantity: "1 · bio",
    });
  });

  it("trims the précision and drops a blank one", () => {
    expect(shoppingQuantityPatch({ hundredths: 200, unit: "kg", note: "  " })).toMatchObject({
      quantityNote: null,
      quantity: "2\u00a0kg",
    });
    expect(shoppingQuantityPatch({ hundredths: 200, unit: "kg", note: " bio " })).toMatchObject({
      quantityNote: "bio",
    });
  });

  it("reads back what it wrote, whichever side D5 picks (property)", () => {
    const random = seededRandom(2520);
    const units = ["piece", "g", "kg", "ml", "cl", "l"] as const;
    for (let run = 0; run < PROPERTY_RUNS; run++) {
      const q: ShoppingQuantity = {
        hundredths: randomInt(random, 1, 999_900),
        unit: randomPick(random, units),
        note: randomPick(random, [null, "bio", "le moins cher", "2 paquets"]),
      };
      const written = updateItem(DEFAULT_LINE.item, {
        ...shoppingQuantityPatch(q),
        fieldsUpdatedAt: groupStamps(stampAt(1)),
      });
      expect(shoppingQuantityOf(written)).toEqual(q);
      expect(readLegacyQuantity(written.quantity)).toEqual(q);
    }
  });
});
