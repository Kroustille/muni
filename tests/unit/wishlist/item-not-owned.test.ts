import { describe, expect, it } from "vitest";

import {
  BOOK_LIBRARY_WIRE_COLUMNS,
  itemToWire,
  itemWireSchema,
  newItem,
  updateItem,
  wireToItem,
  type Item,
  type ItemType,
  type ItemWire,
} from "@/domain/item";
import { merge } from "@/domain/merge";
import { WISHLIST_ITEM_TYPES } from "@/domain/wishlist";

import { BOOK_STATUSES_ALL, book, fixtureId, wishlisted } from "./fixtures";

const NON_WISHLIST_TYPES: readonly ItemType[] = [
  "movie",
  "recipe",
  "shopping",
  "music_artist",
  "music_track",
];

function withoutKey(wire: ItemWire): ItemWire {
  const copy = { ...wire } as Record<string, unknown>;
  delete copy.not_owned;
  const stamps = { ...wire.fields_updated_at };
  delete stamps.not_owned;
  copy.fields_updated_at = stamps;
  return copy as ItemWire;
}

function minimalOf(type: ItemType) {
  return newItem({
    id: fixtureId(),
    type,
    title: "Quelque chose",
    createdAt: "2026-11-05T10:00:00.000Z",
    ...(type === "music_track" ? { artist: "Artiste" } : {}),
    ...(type === "movie" ? { mediaKind: "film" as const } : {}),
  });
}

describe("item field notOwned (« Pas encore chez moi »)", () => {
  it("allows books only in v1", () => {
    expect(WISHLIST_ITEM_TYPES).toEqual(["book"]);
  });

  it("defaults to false on a new item of any type", () => {
    expect(book().notOwned).toBe(false);
    for (const type of NON_WISHLIST_TYPES) expect(minimalOf(type).notOwned).toBe(false);
  });

  it("reads a stored item without the key as « chez moi »", () => {
    const stored = { ...book() } as Partial<Item>;
    delete stored.notOwned;
    expect(updateItem(stored as Item, {}).notOwned).toBe(false);
  });

  it("reads a wire row without the key as « chez moi »", () => {
    const wire = withoutKey(itemToWire(wishlisted()));
    expect(itemWireSchema.parse(wire).not_owned).toBeUndefined();
    expect(wireToItem(wire).notOwned).toBe(false);
  });

  it("accepts the mention on a book in every status, without touching the status", () => {
    for (const status of BOOK_STATUSES_ALL) {
      const marked = updateItem(book({ status }), { notOwned: true });
      expect(marked.notOwned).toBe(true);
      expect(marked.status).toBe(status);
    }
  });

  it("rejects the mention on every other type, in the domain and on the wire", () => {
    for (const type of NON_WISHLIST_TYPES) {
      const item = minimalOf(type);
      expect(() => updateItem(item, { notOwned: true })).toThrow(
        /notOwned must be false outside wishlist types/,
      );
      const wire = { ...itemToWire(item), not_owned: true };
      const parsed = itemWireSchema.safeParse(wire);
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toContain("not_owned");
    }
  });

  it("round-trips through the wire", () => {
    const item = wishlisted({ recommendedBy: "Camille" });
    const wire = itemToWire(item);
    expect(wire.not_owned).toBe(true);
    expect(wireToItem(itemWireSchema.parse(wire))).toEqual(item);
  });

  it("is a book library field with its own wire column", () => {
    expect(BOOK_LIBRARY_WIRE_COLUMNS).toContain("not_owned");
  });

  it("is valid together with a loan (no cross-field rule)", () => {
    const item = updateItem(book({ loanedTo: "Léa", loanedAt: "2026-11-02" }), { notOwned: true });
    expect(item.notOwned).toBe(true);
    expect(item.loanedTo).toBe("Léa");
  });
});

describe("merge of notOwned", () => {
  const stamped = (item: Item, notOwned: boolean, stamp: string): ItemWire => {
    const wire = itemToWire({ ...item, notOwned });
    return { ...wire, fields_updated_at: { ...wire.fields_updated_at, not_owned: stamp } };
  };

  it("takes the later stamp on both sides (« Je l'ai » after the mention)", () => {
    const item = book();
    const marked = stamped(item, true, "1765380002000-0-dev-a");
    const gotIt = stamped(item, false, "1765380009000-0-dev-b");
    for (const merged of [merge(marked, gotIt), merge(gotIt, marked)]) {
      expect(merged.not_owned).toBe(false);
      expect(merged.fields_updated_at.not_owned).toBe("1765380009000-0-dev-b");
    }
  });

  it("keeps a stamped true against a row from an older client without the key", () => {
    const item = book({ title: "Dune" });
    const local = stamped(item, true, "1765380002000-0-dev-a");
    const older = withoutKey(itemToWire({ ...item, title: "Dune (poche)" }));
    const titled = {
      ...older,
      fields_updated_at: { ...older.fields_updated_at, title: "1765380005000-0-dev-old" },
    };
    for (const merged of [merge(local, titled), merge(titled, local)]) {
      expect(merged.not_owned).toBe(true);
      expect(merged.title).toBe("Dune (poche)");
    }
  });
});
