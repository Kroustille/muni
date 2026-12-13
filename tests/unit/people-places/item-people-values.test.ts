import { describe, expect, it, vi } from "vitest";

import { storedPersonValue } from "@/application/people-places/person-field-value";
import {
  itemToBookValues,
  peoplePatchFromValues,
  validateFieldValues,
  valuesFromItem,
} from "@/components/items/item-detail-shared";
import type { BookFieldValues, MovieFieldValues } from "@/components/fields";
import { buildItem, buildPerson } from "./fixtures";

/** 017 T1728: « Conseillé par » and « Prêté à » in the edit form are people. */

const TODAY = "2026-12-13";

function directory() {
  const created: string[] = [];
  const findOrCreate = vi.fn(async (name: string) => {
    created.push(name);
    return { id: `9e750000-0000-4000-8000-${String(created.length).padStart(12, "0")}` };
  });
  return { findOrCreate, created };
}

describe("edit form values", () => {
  it("start from the stored person, else the legacy text", () => {
    const camille = buildPerson();
    const book = buildItem({ type: "book", recommendedByPersonId: camille.id, loanedTo: "Léa" });
    const values = itemToBookValues(book);
    expect(values.recommendedBy).toEqual({ personId: camille.id, name: "" });
    expect(values.loanedTo).toEqual({ personId: null, name: "Léa" });
    expect(storedPersonValue(null, null)).toEqual({ personId: null, name: "" });
  });
});

describe("peoplePatchFromValues", () => {
  it("keeps a picked person and clears the legacy text", async () => {
    const people = directory();
    const camille = buildPerson();
    const book = buildItem({ type: "book", recommendedBy: "Camille" });
    const values: BookFieldValues = {
      ...itemToBookValues(book),
      recommendedBy: { personId: camille.id, name: "Camille" },
    };
    expect(await peoplePatchFromValues(book, values, people, TODAY)).toEqual({
      recommendedByPersonId: camille.id,
      recommendedBy: null,
      loanedToPersonId: null,
      loanedTo: null,
      loanedAt: null,
    });
    expect(people.findOrCreate).not.toHaveBeenCalled();
  });

  it("resolves typed text, and lends today when no day is given", async () => {
    const people = directory();
    const book = buildItem({ type: "book" });
    const values: BookFieldValues = {
      ...itemToBookValues(book),
      recommendedBy: { personId: null, name: "Papa" },
      loanedTo: { personId: null, name: "Léa" },
      loanedAt: "",
    };
    const patch = await peoplePatchFromValues(book, values, people, TODAY);
    expect(people.created).toEqual(["Papa", "Léa"]);
    expect(patch.recommendedByPersonId).toMatch(/1$/);
    expect(patch.loanedToPersonId).toMatch(/2$/);
    expect(patch.loanedAt).toBe(TODAY);
  });

  it("keeps the loan day the form holds", async () => {
    const people = directory();
    const lea = buildPerson({ name: "Léa" });
    const book = buildItem({ type: "book", loanedToPersonId: lea.id, loanedAt: "2026-11-08" });
    const patch = await peoplePatchFromValues(book, itemToBookValues(book), people, TODAY);
    expect(patch).toMatchObject({ loanedToPersonId: lea.id, loanedAt: "2026-11-08" });
  });

  it("writes only the recommender on films and music, nothing on recipes", async () => {
    const people = directory();
    const movie = buildItem({ type: "movie" });
    const values = valuesFromItem(movie) as MovieFieldValues;
    expect(
      await peoplePatchFromValues(
        movie,
        { ...values, recommendedBy: { personId: null, name: "Camille" } },
        people,
        TODAY,
      ),
    ).toEqual({ recommendedByPersonId: expect.any(String), recommendedBy: null });
    const recipe = buildItem({ type: "recipe" });
    expect(await peoplePatchFromValues(recipe, valuesFromItem(recipe), people, TODAY)).toEqual({});
  });

  it("refuses a loan day without a borrower", () => {
    const book = buildItem({ type: "book" });
    const values: BookFieldValues = { ...itemToBookValues(book), loanedAt: "2026-11-08" };
    expect(validateFieldValues(book, values).loanError).toBeDefined();
    const lent = { ...values, loanedTo: { personId: null, name: "Léa" } };
    expect(validateFieldValues(book, lent).loanError).toBeUndefined();
  });
});
