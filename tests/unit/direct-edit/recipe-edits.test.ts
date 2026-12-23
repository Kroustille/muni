import { beforeEach, describe, expect, it } from "vitest";

import {
  cookbookEdit,
  createCookbookEdit,
  ingredientOf,
  ingredientsEdit,
  linesFit,
  pickCookbookEdit,
  removeCookbookEdit,
  sourcePageEdit,
  stepOf,
  stepsEdit,
} from "@/application/direct-edit/recipe-edits";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import type { Cookbook } from "@/domain/cookbook";
import type { Item } from "@/domain/item";

import { editWorld } from "./fixtures";

/** 028 T2871, T2872: a recipe's lines and its ouvrage, through the one door of the pages. */

let world: ReturnType<typeof editWorld>;
let book: Cookbook;
let recipe: Item;
beforeEach(async () => {
  world = editWorld();
  book = await world.cookbooks.upsertCookbook({ title: "Grand Livre", author: "Bocuse" });
  recipe = await world.items.createRecipe(
    "Crêpes",
    {
      ingredients: [
        { quantity: "250 g", name: "farine" },
        { quantity: "", name: "sel" },
      ],
      steps: ["Mélanger", "Cuire"],
    },
    { cookbookId: book.id, sourcePage: "42" },
  );
  await world.repository.clearOutbox([recipe.id]);
  await world.cookbookRepository.clearOutbox([book.id]);
});

const stored = async () => (await world.items.getItem(recipe.id))!;
const storedBook = async (id = book.id) => (await world.cookbooks.getCookbook(id))!;

describe("the lines of a recipe", () => {
  it("reads a line as the form did", () => {
    expect(ingredientOf([" 250 g ", " farine "])).toEqual({ quantity: "250 g", name: "farine" });
    expect(ingredientOf(["250 g", ""])).toEqual({ quantity: "250 g", name: "" });
    expect(ingredientOf([" ", ""])).toBeNull();
    expect(stepOf([" Cuire "])).toBe("Cuire");
    expect(stepOf(["  "])).toBeNull();
  });

  it("removes a line, and « Annuler » puts it back at its place", async () => {
    const was = { quantity: "250 g", name: "farine" };
    const applied = await world.edits.apply(ingredientsEdit(recipe.id, { at: 0, was, next: null }));
    expect((await stored()).ingredients).toEqual([{ quantity: "", name: "sel" }]);
    await world.edits.undo(applied!.undo);
    expect((await stored()).ingredients).toEqual(recipe.ingredients);
  });

  it("holds null rather than an empty list, as the form stored it", async () => {
    await world.edits.apply(stepsEdit(recipe.id, { at: 0, was: "Mélanger", next: null }));
    await world.edits.apply(stepsEdit(recipe.id, { at: 0, was: "Cuire", next: null }));
    expect((await stored()).steps).toBeNull();
  });

  it("adds several pasted lines at once, undone together", async () => {
    const applied = await world.edits.apply(
      stepsEdit(recipe.id, {
        at: 1,
        was: null,
        next: "Laisser reposer",
        more: ["Huiler", "Saler"],
      }),
    );
    expect((await stored()).steps).toEqual([
      "Mélanger",
      "Laisser reposer",
      "Huiler",
      "Saler",
      "Cuire",
    ]);
    await world.edits.undo(applied!.undo);
    expect((await stored()).steps).toEqual(["Mélanger", "Cuire"]);
  });

  it("tells when the list would pass its limit", () => {
    expect(linesFit(["Cuire"], { at: 1, was: null, next: "a".repeat(49_995) })).toBe(true);
    expect(linesFit(["Cuire"], { at: 1, was: null, next: "a".repeat(49_996) })).toBe(false);
    expect(linesFit(["Cuire"], { at: 0, was: "Cuire", next: "a".repeat(50_000) })).toBe(true);
  });
});

describe("the ouvrage of a recipe", () => {
  it("changes for another one and keeps the page; « Annuler » puts the first one back", async () => {
    const other = await world.cookbooks.upsertCookbook({ title: "Desserts" });
    const applied = await world.edits.apply(pickCookbookEdit(recipe.id, other.id));
    expect(await stored()).toMatchObject({ cookbookId: other.id, sourcePage: "42" });
    expect((await stored()).fieldsUpdatedAt.sourcePage).toBe(recipe.fieldsUpdatedAt.sourcePage);
    await world.edits.undo(applied!.undo);
    expect(await stored()).toMatchObject({ cookbookId: book.id, sourcePage: "42" });
  });

  it("never touches the author nor the ISBN of the ouvrage (4909760)", async () => {
    await world.edits.apply(sourcePageEdit(recipe.id, "12"));
    expect((await stored()).sourcePage).toBe("12");
    await world.edits.apply(removeCookbookEdit(recipe.id));
    await world.edits.apply(pickCookbookEdit(recipe.id, book.id));
    expect(await storedBook()).toEqual(book);
    expect(await world.cookbookRepository.outbox()).toEqual([]);
  });

  it("goes with its page, and both come back", async () => {
    const applied = await world.edits.apply(removeCookbookEdit(recipe.id));
    expect(await stored()).toMatchObject({ cookbookId: null, sourcePage: null });
    // No page without an ouvrage.
    expect(await world.edits.apply(sourcePageEdit(recipe.id, "12"))).toBeNull();
    await world.edits.undo(applied!.undo);
    expect(await stored()).toMatchObject({ cookbookId: book.id, sourcePage: "42" });
  });

  it("created then undone: the first one is back, the new one stays among the others", async () => {
    const created = await world.edits.apply(createCookbookEdit(recipe.id, "Desserts"));
    const { cookbookId, sourcePage } = await stored();
    expect(sourcePage).toBe("42");
    expect(await storedBook(cookbookId!)).toMatchObject({ title: "Desserts", deletedAt: null });
    await world.edits.undo(created!.undo);
    expect(await stored()).toMatchObject({ cookbookId: book.id, sourcePage: "42" });
    // The server refuses a recipe naming a deleted ouvrage: none is ever deleted (010).
    expect((await storedBook(cookbookId!)).deletedAt).toBeNull();
  });

  it("writes the author or the ISBN alone, only when changed", async () => {
    expect(await world.edits.apply(cookbookEdit(book.id, "author", " Bocuse "))).toBeNull();
    expect(await world.edits.apply(cookbookEdit(book.id, "isbn", " "))).toBeNull();
    expect(await world.cookbookRepository.outbox()).toEqual([]);

    const applied = await world.edits.apply(cookbookEdit(book.id, "isbn", "978-2"));
    expect(await storedBook()).toMatchObject({ author: "Bocuse", isbn: "978-2" });
    expect((await storedBook()).fieldsUpdatedAt.author).toBe(book.fieldsUpdatedAt.author);
    await world.edits.undo(applied!.undo);
    expect(await storedBook()).toMatchObject({ author: "Bocuse", isbn: null });
  });

  it("undoes a whole sheet at once: the first ouvrage and page, and the shared author", async () => {
    const other = await world.cookbooks.upsertCookbook({ title: "Desserts", author: "Marie" });
    let undo = (await world.edits.apply(pickCookbookEdit(recipe.id, other.id)))!.undo;
    for (const edit of [
      sourcePageEdit(recipe.id, "7"),
      cookbookEdit(other.id, "author", "Marie L."),
      cookbookEdit(other.id, "author", ""),
    ]) {
      undo = mergeUndo(undo, (await world.edits.apply(edit))!.undo);
    }
    expect(await storedBook(other.id)).toMatchObject({ author: null });
    await world.edits.undo(undo);
    expect(await stored()).toMatchObject({ cookbookId: book.id, sourcePage: "42" });
    expect(await storedBook(other.id)).toMatchObject({ author: "Marie" });
  });

  it("keeps an author changed elsewhere while the sheet was open (4909760)", async () => {
    // What the sheet showed when it opened: « Bocuse ».
    await world.cookbooks.upsertCookbook({ id: book.id, title: book.title, author: "Paul Bocuse" });
    await world.edits.apply(sourcePageEdit(recipe.id, "12"));
    await world.edits.apply(cookbookEdit(book.id, "isbn", "978-2"));
    expect(await storedBook()).toMatchObject({ author: "Paul Bocuse", isbn: "978-2" });
  });

  it("gives a new ouvrage the author and ISBN typed after it, and leaves the first one", async () => {
    await world.edits.apply(createCookbookEdit(recipe.id, "Desserts"));
    const { cookbookId } = await stored();
    await world.edits.apply(cookbookEdit(cookbookId!, "author", " Chef "));
    await world.edits.apply(cookbookEdit(cookbookId!, "isbn", "123"));
    expect(await storedBook(cookbookId!)).toMatchObject({
      title: "Desserts",
      author: "Chef",
      isbn: "123",
    });
    expect(await storedBook()).toEqual(book);
  });

  it("refuses a recipe or an ouvrage that is gone", async () => {
    await world.items.deleteItem(recipe.id);
    const page = world.edits.apply(sourcePageEdit(recipe.id, "12"));
    await expect(page).rejects.toBeInstanceOf(EditTargetGoneError);
    const author = world.edits.apply(cookbookEdit("inconnu", "author", "Marie"));
    await expect(author).rejects.toBeInstanceOf(EditTargetGoneError);
  });
});
