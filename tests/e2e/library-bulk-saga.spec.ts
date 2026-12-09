import { expect, test } from "@playwright/test";
import { addItem, locators, openList, signIn, t } from "./list-helpers";
import { openFilters, startListSelection } from "./list-row-helpers";

test("assigns selected movies to a saga", async ({ page }) => {
  await signIn(page);
  await addItem(page, "movie", "Film One");
  await addItem(page, "movie", "Film Two");
  await openList(page, "movies");
  await startListSelection(page);
  await page.getByRole("checkbox", { name: "Film One" }).check();
  await page.getByRole("checkbox", { name: "Film Two" }).check();
  await page.getByRole("button", { name: t("list.selection.assignSaga") }).click();
  await page.getByLabel(t("list.bulk.saga.name")).fill("Ma saga");
  await page.getByLabel(t("list.bulk.saga.order")).fill("1");
  await page.getByRole("button", { name: t("list.bulk.confirm") }).click();
  await expect(locators.itemLink(page, "Film One")).toBeVisible();

  // The saga is now offered in « Filtres ».
  const filters = await openFilters(page);
  await expect(filters.getByRole("button", { name: "Ma saga" })).toBeVisible();
});
