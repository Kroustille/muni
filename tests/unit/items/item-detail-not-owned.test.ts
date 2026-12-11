import { describe, expect, it } from "vitest";

import { bookValuesToPatch, itemToBookValues } from "@/components/items/item-detail-shared";

import { book, wishlisted } from "../wishlist/fixtures";

describe("book edit form: « Pas encore chez moi » (018)", () => {
  it("reads the mention into the form", () => {
    expect(itemToBookValues(wishlisted()).notOwned).toBe(true);
    expect(itemToBookValues(book()).notOwned).toBe(false);
  });

  it("saves the switch with the status unchanged", () => {
    const values = { ...itemToBookValues(book({ status: "read" })), notOwned: true };
    expect(bookValuesToPatch(values)).toMatchObject({ notOwned: true, status: "read" });
  });

  it("leaves the stored mention alone when the form does not carry it", () => {
    const values = itemToBookValues(wishlisted());
    delete values.notOwned;
    expect(bookValuesToPatch(values)).not.toHaveProperty("notOwned");
  });
});
