import { beforeEach, describe, expect, it } from "vitest";

import {
  cookbookEdit,
  createCookbookEdit,
  pickCookbookEdit,
  removeCookbookEdit,
  sourcePageEdit,
} from "@/application/direct-edit/recipe-edits";
import type { UndoPlan } from "@/application/direct-edit/types";
import { createSourcePicks, type SourcePicks } from "@/components/recipe/source-picks";
import type { Cookbook } from "@/domain/cookbook";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

import { editWorld } from "./direct-edit/fixtures";

/** 028 FR-015, FR-020: one opening of « Ouvrage source », one toast, everything back at once. */

let world: ReturnType<typeof editWorld>;
let book: Cookbook;
let recipe: Item;
let shown: { undo: UndoPlan; message: string }[];
let picks: SourcePicks;
beforeEach(async () => {
  world = editWorld();
  book = await world.cookbooks.upsertCookbook({ title: "Grand Livre", author: "Bocuse" });
  recipe = await world.items.createRecipe("Crêpes");
  shown = [];
  picks = createSourcePicks({
    apply: async (edit) => (await world.edits.apply(edit))?.undo ?? null,
    show: (undo, message) => void shown.push({ undo, message }),
  });
});

const source = async () => {
  const { cookbookId, sourcePage } = (await world.items.getItem(recipe.id))!;
  return [cookbookId, sourcePage];
};

describe("one opening of « Ouvrage source »", () => {
  it("says it once, and puts the ouvrage, the page and the shared author back", async () => {
    await picks.pick(pickCookbookEdit(recipe.id, book.id));
    await picks.pick(sourcePageEdit(recipe.id, "42"));
    // Left by closing the sheet: the last write is still running.
    void picks.pick(cookbookEdit(book.id, "author", "Paul Bocuse"));
    await picks.closed();
    expect(shown.map(({ message }) => message)).toEqual([t("recipe.edit.added.source")]);
    expect((await world.cookbooks.getCookbook(book.id))!.author).toBe("Paul Bocuse");

    await world.edits.undo(shown[0]!.undo);
    expect(await source()).toEqual([null, null]);
    expect((await world.cookbooks.getCookbook(book.id))!.author).toBe("Bocuse");
  });

  it("says nothing when it ends as it started", async () => {
    await picks.closed();
    await picks.pick(pickCookbookEdit(recipe.id, book.id));
    await picks.pick(removeCookbookEdit(recipe.id));
    await picks.pick(createCookbookEdit(recipe.id, "Desserts"));
    await picks.pick(removeCookbookEdit(recipe.id));
    await picks.closed();
    expect(shown).toEqual([]);
  });

  it("names a change, a shared one, and a removal; each opening starts again", async () => {
    await picks.pick(pickCookbookEdit(recipe.id, book.id));
    await picks.closed();
    await picks.pick(sourcePageEdit(recipe.id, "12"));
    await picks.closed();
    await picks.pick(cookbookEdit(book.id, "isbn", "978"));
    await picks.closed();
    await picks.pick(removeCookbookEdit(recipe.id));
    await picks.closed();
    expect(shown.map(({ message }) => message)).toEqual([
      t("recipe.edit.added.source"),
      t("recipe.edit.saved.source"),
      t("recipe.edit.saved.source"),
      t("recipe.edit.removed.source"),
    ]);
    await world.edits.undo(shown[3]!.undo);
    expect(await source()).toEqual([book.id, "12"]);
  });
});
