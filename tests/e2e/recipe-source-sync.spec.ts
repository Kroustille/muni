import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, addItemAndComplete, editItem, openItem, saveItem, signIn } from "./list-helpers";

test("a recipe marked « Cuisiné » on one device shows as cooked on the other", async ({
  browser,
}) => {
  const cookedOn = fr["detail.status.cookedOn"].split("{date}")[0]!.trim();
  const pageA = await browser.newPage();
  await signIn(pageA);
  await addItem(pageA, "recipe", "Gratin synchro");
  await openItem(pageA, "Gratin synchro");
  const recipeUrl = pageA.url();

  // Second device for the same account: it holds the recipe, not cooked yet.
  const storageState = await pageA.context().storageState();
  const contextB = await browser.newContext({ storageState });
  const pageB = await contextB.newPage();
  await expect(async () => {
    await pageB.goto(recipeUrl);
    await expect(pageB.getByTestId("detail-edit")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(pageB.getByText(cookedOn)).toHaveCount(0);

  // The cook alone, with no other write on A, reaches B.
  await pageA.getByRole("button", { name: fr["recipe.cooked.action"], exact: true }).click();
  await expect(pageA.getByText(cookedOn)).toBeVisible();
  await expect(async () => {
    await pageB.goto(recipeUrl);
    await expect(pageB.getByText(cookedOn)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  await contextB.close();
  await pageA.context().close();
});

test("cookbook author syncs after server round-trip", async ({ browser }) => {
  const pageA = await browser.newPage();
  await signIn(pageA);
  // Quick-add takes the title; the cookbook source is set through « Compléter ».
  await addItemAndComplete(pageA, "recipe", "Sync Cake");
  await pageA.getByText(fr["recipe.source.section"]).click();
  await pageA.getByLabel(fr["recipe.source.cookbook"]).fill("Sync Book");
  await pageA
    .getByRole("option", { name: fr["recipe.source.create"].replace("{query}", "Sync Book") })
    .click();
  await pageA.getByLabel(fr["recipe.source.author"]).fill("Chef Sync");
  await saveItem(pageA);

  await pageA.reload();
  await editItem(pageA);
  await expect(pageA.getByLabel(fr["recipe.source.author"])).toHaveValue("Chef Sync");

  // Second device for the same account: same session cookie, empty local data.
  const storageState = await pageA.context().storageState();
  const contextB = await browser.newContext({ storageState });
  const pageB = await contextB.newPage();

  await expect(async () => {
    await pageB.goto("/search");
    await pageB.getByPlaceholder(fr["search.placeholder"]).fill("Sync Cake");
    await expect(pageB.getByRole("link", { name: "Sync Cake" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  await openItem(pageB, "Sync Cake", { edit: true });
  await expect(pageB.getByLabel(fr["recipe.source.author"])).toHaveValue("Chef Sync");

  await contextB.close();
  await pageA.context().close();
});
