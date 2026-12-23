import { describe, expect, it } from "vitest";

import type { AddedEntry } from "@/application/quick-add/quick-add-actions";
import { completeHref } from "@/components/quick-add/quick-add-labels";
import { ITEM_TYPES } from "@/domain/item";

/** 028 FR-035: « Compléter » opens the page, edited where it is read. */
describe("« Compléter »", () => {
  const added = (entry: object) => ({ id: "x", ...entry }) as AddedEntry;

  it("opens the page of a souvenir", () => {
    expect(completeHref(added({ target: "souvenir" }))).toBe("/souvenirs/x");
  });

  it.each(ITEM_TYPES)("opens the page of %s", (type) => {
    expect(completeHref(added({ target: "item", itemType: type }))).toBe("/items/x");
  });
});
