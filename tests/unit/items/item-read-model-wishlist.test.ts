import { describe, expect, it } from "vitest";

import {
  heroRecommenderLine,
  informationRows,
  showsNotOwnedChip,
} from "@/components/items/item-read-model";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

const CTX = { todayKey: "2026-12-10", timeZone: "Europe/Paris" };

function make(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  return newItem({
    id: "00000000-0000-4000-8000-000000000b18",
    title: "Veiller sur elle",
    createdAt: "2026-11-01T10:00:00.000Z",
    ...input,
  });
}

describe("book hero (018)", () => {
  it("reads « Conseillé par Camille » under the author line", () => {
    expect(heroRecommenderLine(make({ type: "book", recommendedBy: "Camille" }))).toBe(
      "Conseillé par Camille",
    );
  });

  it("has no line without a recommender, or for other types", () => {
    expect(heroRecommenderLine(make({ type: "book" }))).toBeNull();
    expect(heroRecommenderLine(make({ type: "book", recommendedBy: "  " }))).toBeNull();
    expect(
      heroRecommenderLine(make({ type: "movie", mediaKind: "film", recommendedBy: "Camille" })),
    ).toBeNull();
  });

  it("shows the « Pas encore chez moi » chip only when the mention is set", () => {
    expect(showsNotOwnedChip(make({ type: "book", notOwned: true }))).toBe(true);
    expect(showsNotOwnedChip(make({ type: "book" }))).toBe(false);
    const stored = { ...make({ type: "book" }) } as Partial<Item>;
    delete stored.notOwned;
    expect(showsNotOwnedChip(stored as Item)).toBe(false);
  });
});

describe("Informations (018)", () => {
  it("no longer repeats the recommender for books (it is in the hero)", () => {
    const rows = informationRows(make({ type: "book", recommendedBy: "Camille" }), CTX);
    expect(rows.map((row) => row.key)).not.toContain("recommendedBy");
  });

  it("keeps « Conseillé par » for films", () => {
    const rows = informationRows(
      make({ type: "movie", mediaKind: "film", recommendedBy: "Camille" }),
      CTX,
    );
    expect(rows.at(-1)).toEqual({ key: "recommendedBy", label: "Conseillé par", value: "Camille" });
  });
});
