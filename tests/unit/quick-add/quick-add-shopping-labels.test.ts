import { describe, expect, it } from "vitest";

import type { AddedShopping } from "@/application/quick-add/quick-add-actions";
import { previewShoppingAdd } from "@/application/shopping/shopping-add";
import { shoppingAddContextOf } from "@/application/shopping/shopping-lines";
import { livePin } from "@/components/quick-add/shopping-quantity-row";
import {
  itemMatchText,
  manualRowText,
  shoppingAddedMessage,
  shoppingLabelText,
} from "@/components/quick-add/quick-add-labels";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import {
  CHECKED_LINE,
  DEFAULT_LINE,
  LEGACY_NOTE_LINE,
  STRUCTURED_LINE,
  STRUCTURED_WITH_NOTE_LINE,
} from "../shopping/fixtures";

/** 025 T2532, T2536: the « Ajouter aux courses » row, the footer chips and the messages. */

const q = (
  hundredths: number,
  unit: QuantityUnit,
  note: string | null = null,
): ShoppingQuantity => ({
  hundredths,
  unit,
  note,
});

describe("the « Ajouter aux courses » row", () => {
  it("reads the typed quantity, else the name alone", () => {
    expect(manualRowText("shopping", "2 kg pommes")).toEqual({
      title: "pommes · 2\u00a0kg",
      meta: "Ajouter aux courses",
    });
    expect(manualRowText("shopping", "Pastis 51").title).toBe("Pastis 51");
  });

  it("says a merge or a revive before the add", () => {
    const ctx = shoppingAddContextOf([STRUCTURED_LINE.item, CHECKED_LINE.item, DEFAULT_LINE.item]);
    expect(manualRowText("shopping", "lait 1 L", previewShoppingAdd(ctx, "lait 1 L")).meta).toBe(
      "Déjà dans ta liste : 2\u00a0L → 3\u00a0L",
    );
    expect(manualRowText("shopping", "beurre", previewShoppingAdd(ctx, "beurre")).meta).toBe(
      "Dans le panier : il revient dans ta liste",
    );
    expect(
      manualRowText("shopping", "kinder bueno", previewShoppingAdd(ctx, "kinder bueno")).meta,
    ).toBe("Déjà dans ta liste : 1 → 2");
  });
});

describe("after an add", () => {
  const added = (overrides: Partial<AddedShopping>): AddedShopping => ({
    target: "item",
    id: "id",
    itemType: "shopping",
    status: null,
    mediaKind: null,
    title: "Lait",
    finish: null,
    notOwned: false,
    recommendedBy: null,
    recommendedByPersonId: null,
    outcome: "created",
    label: { name: "lait", quantity: q(100, "l") },
    total: q(100, "l"),
    undo: null,
    ...overrides,
  });

  it("labels the footer chip with the quantity added", () => {
    expect(shoppingLabelText({ name: "lait", quantity: q(100, "l") })).toBe("lait · 1\u00a0L");
    expect(shoppingLabelText({ name: "pain", quantity: q(100, "piece") })).toBe("pain");
  });

  it("tells a merge's total and a revival, nothing for a new line", () => {
    expect(shoppingAddedMessage(added({ outcome: "merged", total: q(300, "l") }))).toBe(
      "Lait : 3\u00a0L au total",
    );
    expect(
      shoppingAddedMessage(added({ outcome: "merged", title: "Kinder", total: q(200, "piece") })),
    ).toBe("Kinder : 2 au total");
    expect(shoppingAddedMessage(added({ outcome: "revived", title: "Beurre" }))).toBe(
      "Beurre : remis dans ta liste",
    );
    expect(shoppingAddedMessage(added({}))).toBeNull();
  });
});

describe("a shopping match in « Déjà chez toi »", () => {
  it("shows the quantity as the list writes it, then the précision", () => {
    expect(itemMatchText(STRUCTURED_WITH_NOTE_LINE.item).meta).toBe("Courses · 2\u00a0kg · bio");
    expect(itemMatchText(LEGACY_NOTE_LINE.item).meta).toBe("Courses · un peu");
    expect(itemMatchText(DEFAULT_LINE.item).meta).toBe("Courses");
  });
});

describe("the pin rule (FR-015)", () => {
  const pin = { basis: q(200, "piece"), quantity: q(200, "l") };

  it("holds while the text reads the same quantity", () => {
    expect(livePin(pin, q(200, "piece"))).toBe(pin);
  });

  it("gives way to a newly read quantity", () => {
    expect(livePin(pin, q(300, "piece"))).toBeNull();
    expect(livePin(null, q(200, "piece"))).toBeNull();
  });
});
