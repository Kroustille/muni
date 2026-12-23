import { describe, expect, it } from "vitest";

import type { AddedEntry } from "@/application/quick-add/quick-add-actions";
import { isDirectItemType } from "@/components/items/direct-types";
import { completeHref } from "@/components/quick-add/quick-add-labels";
import { ITEM_TYPES } from "@/domain/item";

/** 028 FR-035: « Compléter » opens the page; the types that still have a form open it (stage 3). */
describe("« Compléter »", () => {
  const added = (entry: object) => ({ id: "x", ...entry }) as AddedEntry;

  it("opens the page of a souvenir", () => {
    expect(completeHref(added({ target: "souvenir" }))).toBe("/souvenirs/x");
  });

  it.each(ITEM_TYPES.filter(isDirectItemType))("opens the page of %s", (type) => {
    expect(completeHref(added({ target: "item", itemType: type }))).toBe("/items/x");
  });

  const withForm = ITEM_TYPES.filter((type) => !isDirectItemType(type));
  it.each(withForm)("opens the form of %s", (type) => {
    expect(completeHref(added({ target: "item", itemType: type }))).toBe("/items/x?edit=1");
  });
});
