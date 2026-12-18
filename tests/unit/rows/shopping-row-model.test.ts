import { describe, expect, it } from "vitest";

import { shoppingRowView } from "@/components/rows/shopping-row-model";
import { newItem, type Item } from "@/domain/item";
import { shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import { findProduct } from "@/domain/shopping/product-lookup";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

/** 025 US2 (FR-021–FR-024): what a shopping row shows at its right, under its name, and says. */

const NBSP = "\u00a0";

function line(title: string, quantity: ShoppingQuantity | null = null, legacy?: string): Item {
  const base = newItem({
    id: "00000000-0000-4000-8025-000000000001",
    type: "shopping",
    title,
    createdAt: "2026-12-18T09:00:00.000Z",
    quantity: legacy ?? null,
  });
  return quantity ? { ...base, ...shoppingQuantityPatch(quantity) } : base;
}

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) => ({
  hundredths,
  unit,
  note,
});

const view = (item: Item) => shoppingRowView(item, findProduct(item.title));

describe("shoppingRowView", () => {
  it("shows nothing and names the link after the title at the default", () => {
    expect(view(line("Kinder Bueno"))).toEqual({
      quantity: null,
      precision: null,
      linkLabel: undefined,
    });
  });

  it("shows a unit even at 1 and spells it out for screen readers (FR-024)", () => {
    expect(view(line("Lait", q(100, "l")))).toEqual({
      quantity: `1${NBSP}L`,
      precision: null,
      linkLabel: "Lait, quantité : 1 litre",
    });
    expect(view(line("Pommes", q(200, "kg"))).linkLabel).toBe(
      "Pommes, quantité : 2 kilogrammes",
    );
    expect(view(line("Vin", q(7500, "cl"))).linkLabel).toBe("Vin, quantité : 75 centilitres");
  });

  it("shows a number alone from 2", () => {
    expect(view(line("Citrons", q(300)))).toMatchObject({
      quantity: "3",
      linkLabel: "Citrons, quantité : 3",
    });
  });

  it("shows the lots on a lot product, with the exact count in the name (US2-3)", () => {
    expect(view(line("Œufs", q(700)))).toEqual({
      quantity: "2 boîtes de 6",
      precision: null,
      linkLabel: "Œufs, quantité : 7 œufs, 2 boîtes de 6",
    });
    expect(view(line("Œufs", q(600))).quantity).toBe("1 boîte de 6");
  });

  it("puts the précision under the name and at the end of the name (FR-023)", () => {
    expect(view(line("Pommes", q(200, "kg", "bio")))).toEqual({
      quantity: `2${NBSP}kg`,
      precision: "bio",
      linkLabel: "Pommes, quantité : 2 kilogrammes, bio",
    });
    // At the default, the précision still shows, with the link named after the title.
    expect(view(line("Pain", q(100, "piece", "complet")))).toEqual({
      quantity: null,
      precision: "complet",
      linkLabel: undefined,
    });
  });

  it("reads a pre-025 text (FR-028)", () => {
    expect(view(line("Pommes", null, "1kg"))).toMatchObject({ quantity: `1${NBSP}kg` });
    expect(view(line("Pâtes", null, "2 paquets"))).toMatchObject({
      quantity: "2",
      precision: "paquets",
    });
    expect(view(line("Persil", null, "un peu"))).toMatchObject({
      quantity: null,
      precision: "un peu",
    });
  });
});
