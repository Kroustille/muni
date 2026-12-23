import { describe, expect, it } from "vitest";

import { showsNotOwnedChip } from "@/components/items/item-read-model";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

function make(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  return newItem({
    id: "00000000-0000-4000-8000-000000000b18",
    title: "Veiller sur elle",
    createdAt: "2026-11-01T10:00:00.000Z",
    ...input,
  });
}

describe("book hero (018)", () => {
  it("shows the « Pas encore chez moi » chip only when the mention is set", () => {
    expect(showsNotOwnedChip(make({ type: "book", notOwned: true }))).toBe(true);
    expect(showsNotOwnedChip(make({ type: "book" }))).toBe(false);
    const stored = { ...make({ type: "book" }) } as Partial<Item>;
    delete stored.notOwned;
    expect(showsNotOwnedChip(stored as Item)).toBe(false);
  });
});
