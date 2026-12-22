import { beforeEach, describe, expect, it } from "vitest";

import { createCookbookUseCases } from "@/application/cookbooks/cookbook-use-cases";
import { createItemUseCases } from "@/application/items";
import {
  recipeSourcePayloadFromValues,
  withStoredCookbook,
  type RecipeFieldValues,
} from "@/components/fields/recipe-fields";
import { itemToRecipeValues, recipeValuesToPatch } from "@/components/items/item-detail-shared";
import type { Cookbook } from "@/domain/cookbook";
import type { Item } from "@/domain/item";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { createMemoryCookbookRepository } from "../../helpers/memory-cookbook-repository";

/** The recipe's edit form writes on a cookbook shared by every recipe of that book. */
function setup() {
  const items = new InMemoryItemRepository();
  const repository = createMemoryCookbookRepository();
  let clock = Date.parse("2026-01-01T10:00:00.000Z");
  let counter = 0;
  const idGenerator = {
    newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
  };
  const now = () => (clock += 1000);
  const cookbooks = createCookbookUseCases({ repository, meta: items.meta, idGenerator, now });
  const useCases = createItemUseCases({ repository: items, idGenerator, now, cookbooks });
  return { cookbooks, useCases };
}

let ctx: ReturnType<typeof setup>;
let cookbook: Cookbook;
let recipe: Item;

beforeEach(async () => {
  ctx = setup();
  cookbook = await ctx.cookbooks.upsertCookbook({
    title: "Grand Livre",
    author: "Paul Bocuse",
    isbn: "9782012345678",
  });
  recipe = await ctx.useCases.createRecipe(
    "Crêpes",
    {},
    { cookbookId: cookbook.id, sourcePage: "42" },
  );
});

const save = (values: RecipeFieldValues) =>
  ctx.useCases.updateRecipe(
    recipe.id,
    recipeValuesToPatch(values),
    recipeSourcePayloadFromValues(values),
  );

const loaded = () => withStoredCookbook(itemToRecipeValues(recipe), cookbook);

describe("recipe form and its shared cookbook", () => {
  it("leaves the cookbook alone when saved before it is loaded", async () => {
    const saved = await save({ ...itemToRecipeValues(recipe), title: "Crêpes fines" });

    expect(saved).toMatchObject({
      title: "Crêpes fines",
      cookbookId: cookbook.id,
      sourcePage: "42",
    });
    expect(await ctx.cookbooks.getCookbook(cookbook.id)).toEqual(cookbook);
  });

  it("fills in the stored cookbook, keeping a search typed meanwhile", () => {
    expect(loaded()).toMatchObject({
      cookbookQuery: "Grand Livre",
      cookbookAuthor: "Paul Bocuse",
      cookbookIsbn: "9782012345678",
    });
    const typed = { ...itemToRecipeValues(recipe), cookbookQuery: "Des" };
    expect(withStoredCookbook(typed, cookbook)).toMatchObject({
      cookbookQuery: "Des",
      cookbookAuthor: "Paul Bocuse",
    });
  });

  it("ignores a cookbook that loads after another one was chosen", () => {
    const other = { ...itemToRecipeValues(recipe), cookbookId: null, pendingCookbookTitle: "Neuf" };
    expect(withStoredCookbook(other, cookbook)).toBe(other);
  });

  it("keeps an author changed elsewhere while the form was open", async () => {
    const values = loaded();
    await ctx.cookbooks.upsertCookbook({
      id: cookbook.id,
      title: cookbook.title,
      author: "Bocuse",
    });

    await save({ ...values, title: "Crêpes fines" });

    expect((await ctx.cookbooks.getCookbook(cookbook.id))?.author).toBe("Bocuse");
  });

  it("writes only the field the owner changed", async () => {
    await save({ ...loaded(), cookbookAuthor: "P. Bocuse" });

    const stored = await ctx.cookbooks.getCookbook(cookbook.id);
    expect(stored).toMatchObject({ author: "P. Bocuse", isbn: "9782012345678" });
    expect(stored?.fieldsUpdatedAt.isbn).toBeUndefined();
  });

  it("clears the author or the ISBN emptied on purpose", async () => {
    await save({ ...loaded(), cookbookAuthor: " ", cookbookIsbn: "" });

    expect(await ctx.cookbooks.getCookbook(cookbook.id)).toMatchObject({
      author: null,
      isbn: null,
    });
  });

  it("gives a new cookbook the author and ISBN typed with it", async () => {
    const saved = await save({
      ...itemToRecipeValues(recipe),
      cookbookId: null,
      pendingCookbookTitle: "Desserts",
      cookbookAuthor: "Chef",
      cookbookIsbn: "123",
    });

    expect(await ctx.cookbooks.getCookbook(saved.cookbookId!)).toMatchObject({
      title: "Desserts",
      author: "Chef",
      isbn: "123",
    });
  });
});
