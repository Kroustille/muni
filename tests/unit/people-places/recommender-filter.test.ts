import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  applyListFilters,
  EMPTY_LIST_FILTERS,
  filterOptionsFor,
  rowIndicator,
} from "@/application/lists/list-view";
import { buildItem, buildPerson } from "./fixtures";

/** 017 T1729: Filtres « Conseillé par » and loans held by people. */

const camille = buildPerson();
const papa = buildPerson({ name: "Papa" });
const lea = buildPerson({ name: "Léa" });

const books = [
  buildItem({ type: "book", title: "A", recommendedByPersonId: camille.id }),
  buildItem({ type: "book", title: "B", recommendedByPersonId: camille.id }),
  buildItem({ type: "book", title: "C", recommendedByPersonId: papa.id }),
  buildItem({ type: "book", title: "D", loanedToPersonId: lea.id, loanedAt: "2026-11-08" }),
  buildItem({ type: "book", title: "E", recommendedBy: "Ancien texte" }),
];

describe("« Conseillé par » filter", () => {
  it("offers the people who recommended at least one item of the list, once each", () => {
    expect(filterOptionsFor("book", books).recommenders.sort()).toEqual(
      [camille.id, papa.id].sort(),
    );
    expect(filterOptionsFor("recipe", books).recommenders).toEqual([]);
  });

  it("keeps the items that person recommended, and counts as one active choice", () => {
    const filters = { ...EMPTY_LIST_FILTERS, recommenderId: camille.id };
    expect(applyListFilters("book", books, filters).map((item) => item.title)).toEqual(["A", "B"]);
    expect(activeFilterCount(filters)).toBe(1);
  });

  it("filters films too", () => {
    const movies = [
      buildItem({ type: "movie", title: "Past Lives", recommendedByPersonId: camille.id }),
      buildItem({ type: "movie", title: "Alien" }),
    ];
    const filters = { ...EMPTY_LIST_FILTERS, recommenderId: camille.id };
    expect(applyListFilters("movie", movies, filters).map((item) => item.title)).toEqual([
      "Past Lives",
    ]);
  });
});

describe("loans held by a person", () => {
  it("count as lent in « Prêtés » and the row indicator", () => {
    const filters = { ...EMPTY_LIST_FILTERS, loanedOnly: true };
    expect(applyListFilters("book", books, filters).map((item) => item.title)).toEqual(["D"]);
    expect(rowIndicator(books[3]!)).toEqual({ kind: "loan" });
  });
});
