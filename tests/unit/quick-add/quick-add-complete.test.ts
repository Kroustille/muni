import { describe, expect, it } from "vitest";

import type { AddedEntry } from "@/application/quick-add/quick-add-actions";
import { completeHref } from "@/components/quick-add/quick-add-labels";
import { ITEM_TYPES, type ItemType } from "@/domain/item";

/** 028 FR-035: « Compléter » opens the page; the types that still have a form open it (stage 3). */
describe("« Compléter »", () => {
  const added = (entry: object) => ({ id: "x", ...entry }) as AddedEntry;

  it("opens the page of a book, a film or a souvenir", () => {
    expect(completeHref(added({ target: "item", itemType: "book" }))).toBe("/items/x");
    expect(completeHref(added({ target: "item", itemType: "movie" }))).toBe("/items/x");
    expect(completeHref(added({ target: "souvenir" }))).toBe("/souvenirs/x");
  });

  const direct: readonly ItemType[] = ["book", "movie"];
  it.each(ITEM_TYPES.filter((type) => !direct.includes(type)))("opens the form of %s", (type) => {
    expect(completeHref(added({ target: "item", itemType: type }))).toBe("/items/x?edit=1");
  });
});
