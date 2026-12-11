import { describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createQuickAddActions } from "@/application/quick-add/quick-add-actions";
import {
  buildLibraryIndex,
  existingItem,
  existingItemId,
  type CatalogHit,
} from "@/application/quick-add/quick-add-query";
import { existingItemMeta } from "@/components/quick-add/quick-add-labels";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { book, wishlisted } from "../wishlist/fixtures";

/** 018 US2: a scanned or searched book already on the wishlist offers « Je l'ai ». */

const hit = (isbn: string): CatalogHit => ({
  kind: "book",
  key: `book:${isbn}`,
  hit: { isbn, title: "Veiller sur elle" },
});

describe("library index", () => {
  it("returns the existing item of a catalog hit deduped by ISBN", () => {
    const wished = wishlisted({ isbn: "9782378803759" });
    const index = buildLibraryIndex([wished, book({ isbn: "9782070612758" })]);
    expect(existingItem(hit("978-2-37880-375-9"), index)).toBe(wished);
    expect(existingItemId(hit("9782378803759"), index)).toBe(wished.id);
    expect(existingItem(hit("9782246831761"), index)).toBeNull();
  });
});

describe("existing row meta", () => {
  it("reads « Pas encore chez moi » for a wishlisted book, else « Déjà dans ta bibliothèque »", () => {
    expect(existingItemMeta(wishlisted())).toBe("Pas encore chez moi");
    expect(existingItemMeta(book())).toBe("Déjà dans ta bibliothèque");
  });
});

describe("gotIt", () => {
  it("clears only the mention", async () => {
    const repository = new InMemoryItemRepository();
    await repository.meta.set("deviceId", "device-a");
    let counter = 0;
    const items = createItemUseCases({
      repository,
      idGenerator: {
        newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
      },
      now: () => Date.parse("2026-12-10T10:00:00.000Z"),
    });
    const created = await items.createItem("book", "Veiller sur elle", {
      status: "read",
      recommendedBy: "Camille",
      notOwned: true,
    });
    const actions = createQuickAddActions({
      items,
      catalog: { lookupIsbn: vi.fn(), movieDetail: vi.fn() },
      now: () => Date.parse("2026-12-10T10:00:00.000Z"),
    });
    const update = vi.spyOn(items, "updateItem");

    const updated = await actions.gotIt(created.id);
    expect(update).toHaveBeenCalledWith(created.id, { notOwned: false });
    expect(updated).toMatchObject({ notOwned: false, status: "read", recommendedBy: "Camille" });
    expect((await repository.get(created.id))?.notOwned).toBe(false);

    // « Annuler » brings the mention back, nothing else.
    const restored = await actions.undoGotIt(created.id);
    expect(update).toHaveBeenLastCalledWith(created.id, { notOwned: true });
    expect(restored).toMatchObject({ notOwned: true, status: "read" });
  });
});
