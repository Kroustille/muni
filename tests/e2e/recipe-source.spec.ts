import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItemAndComplete, editItem, saveItem, signIn } from "./list-helpers";

/** Quick-add takes the title; the cookbook source is set through « Compléter ». */
async function setCookbook(page: Page, query: string, option: string): Promise<void> {
  await page.getByText(fr["recipe.source.section"]).click();
  await page.getByLabel(fr["recipe.source.cookbook"]).fill(query);
  await page.getByRole("option", { name: option }).click();
}

test("add recipe with cookbook source and page", async ({ page }) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Crêpes");
  await setCookbook(
    page,
    "Grand Livre",
    fr["recipe.source.create"].replace("{query}", "Grand Livre"),
  );
  await page.getByLabel(fr["recipe.source.page"]).fill("42");
  await saveItem(page);
  await expect(page.getByTestId("detail-information")).toContainText("Grand Livre, p. 42");
  await page.reload();
  await editItem(page);
  await expect(page.getByLabel(fr["recipe.source.cookbook"])).toHaveValue("Grand Livre");
  await expect(page.getByLabel(fr["recipe.source.page"])).toHaveValue("42");
});

test("search finds recipes by cookbook title", async ({ page }) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Tarte A");
  await setCookbook(
    page,
    "Desserts faciles",
    fr["recipe.source.create"].replace("{query}", "Desserts faciles"),
  );
  await saveItem(page);

  await page.goto("/");
  await addItemAndComplete(page, "recipe", "Tarte B");
  await setCookbook(page, "Desserts", "Desserts faciles");
  await saveItem(page);

  await page.goto("/search");
  await page.getByPlaceholder(fr["search.placeholder"]).fill("dessert");
  await expect(page.getByRole("link", { name: "Tarte A" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tarte B" })).toBeVisible();
});

test("the author of a shared cookbook stays when another recipe is edited, and clears on purpose", async ({
  page,
}) => {
  await signIn(page);
  await addItemAndComplete(page, "recipe", "Soupe A");
  await setCookbook(page, "Potages", fr["recipe.source.create"].replace("{query}", "Potages"));
  await page.getByLabel(fr["recipe.source.author"]).fill("Chef Potage");
  await page.getByLabel(fr["recipe.source.isbn"]).fill("9782012345678");
  await saveItem(page);

  await page.goto("/");
  await addItemAndComplete(page, "recipe", "Soupe B");
  await setCookbook(page, "Potages", "Potages");
  await expect(page.getByLabel(fr["recipe.source.author"])).toHaveValue("Chef Potage");
  await saveItem(page);

  await page.reload();
  await editItem(page);
  await page.getByLabel(fr["recipe.source.page"]).fill("12");
  await saveItem(page);
  await editItem(page);
  await expect(page.getByLabel(fr["recipe.source.author"])).toHaveValue("Chef Potage");
  await page.getByLabel(fr["recipe.source.author"]).fill("");
  await saveItem(page);

  await page.reload();
  await editItem(page);
  await expect(page.getByLabel(fr["recipe.source.isbn"])).toHaveValue("9782012345678");
  await expect(page.getByLabel(fr["recipe.source.author"])).toHaveValue("");
});
