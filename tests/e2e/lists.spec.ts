import { expect, test } from "@playwright/test";
import {
  addItem,
  editItem,
  listPath,
  locators,
  saveItem,
  openItem,
  openList,
  selectors,
  signIn,
  t,
} from "./list-helpers";
import { holdItemStore, openListTab, row, seedItems, setRowStatus } from "./list-row-helpers";

test("checks off a shopping item on the list", async ({ page }) => {
  await signIn(page);
  const name = "Lait";
  await addItem(page, "shopping", name);
  await openList(page, "shopping");

  const checkbox = locators.shoppingCheck(page, name);
  await expect(checkbox).not.toBeChecked();
  await checkbox.click();
  await expect(checkbox).toBeChecked();

  await page.reload();
  await expect(locators.shoppingCheck(page, name)).toBeChecked();
});

test("a check the list shows is already saved, even with the app closed right after", async ({
  page,
}) => {
  await signIn(page);
  const name = "Beurre";
  await addItem(page, "shopping", name);
  await openList(page, "shopping");
  const checkbox = locators.shoppingCheck(page, name);
  await expect(checkbox).not.toBeChecked();

  // The store is busy (a sync writing): the write waits, and the box waits for the write.
  await holdItemStore(page, 1_000);
  await checkbox.click();
  await expect(checkbox).toBeChecked();
  await page.reload();

  await expect(locators.shoppingCheck(page, name)).toBeChecked();
});

test("shows the rating on the row only when a book is read, and keeps it", async ({ page }) => {
  await signIn(page);
  const title = "Le Petit Prince";
  await seedItems(page, [{ type: "book", title, status: "to_read", rating: 4 }]);
  await openList(page, "books");

  const stars = row(page, title).getByRole("img", { name: "4 étoiles sur 5" });
  await expect(row(page, title)).toBeVisible();
  await expect(stars).toHaveCount(0);

  await setRowStatus(page, title, "read");
  await openListTab(page, "read");
  await expect(stars).toBeVisible();

  await setRowStatus(page, title, "to_read");
  await openListTab(page, "to_read");
  await expect(row(page, title)).toBeVisible();
  await expect(stars).toHaveCount(0);

  await setRowStatus(page, title, "read");
  await openListTab(page, "read");
  await expect(stars).toBeVisible();
});

test("filters books by status with the list tabs", async ({ page }) => {
  await signIn(page);
  const toRead = "1984";
  const reading = "Dune";
  const read = "Bel-Ami";
  await addItem(page, "book", toRead);
  await addItem(page, "book", reading);
  await addItem(page, "book", read);
  await openList(page, "books");

  const toReadRow = row(page, toRead);
  const readingRow = row(page, reading);
  const readRow = row(page, read);

  await setRowStatus(page, reading, "reading");
  await setRowStatus(page, read, "read");

  await openListTab(page, "all");
  await expect(toReadRow).toBeVisible();
  await expect(readingRow).toBeVisible();
  await expect(readRow).toBeVisible();

  await openListTab(page, "to_read");
  await expect(toReadRow).toBeVisible();
  await expect(readingRow).toHaveCount(0);
  await expect(readRow).toHaveCount(0);

  await openListTab(page, "reading");
  await expect(readingRow).toBeVisible();
  await expect(toReadRow).toHaveCount(0);

  await openListTab(page, "read");
  await expect(readRow).toBeVisible();
  await expect(toReadRow).toHaveCount(0);
});

test("edits a recipe and persists ingredients and steps after reload", async ({ page }) => {
  await signIn(page);
  const title = "Crêpes";
  await addItem(page, "recipe", title);
  await openList(page, "recipes");
  await openItem(page, title);
  await expect(page).toHaveURL(/\/items\/[^/?]+$/);
  await editItem(page);

  await page.getByLabel(selectors.fieldNotes).fill("Pour le goûter");
  await page.getByRole("button", { name: selectors.addIngredient }).click();
  const ingredientRows = page
    .getByRole("group", { name: selectors.fieldIngredients })
    .getByRole("listitem");
  await ingredientRows.nth(0).getByLabel(t("field.quantity")).fill("250 g");
  await ingredientRows.nth(0).getByLabel(t("field.name")).fill("farine");

  const stepFields = page.getByRole("group", { name: selectors.fieldSteps }).getByRole("textbox");
  if ((await stepFields.count()) === 0) {
    await page.getByRole("button", { name: selectors.addStep }).click();
  }
  await stepFields.nth(0).fill("Mélanger la pâte");
  await page.getByRole("button", { name: selectors.addStep }).click();
  await stepFields.nth(1).fill("Cuire à la poêle");

  await saveItem(page);
  await expect(page.getByTestId("detail-impressions")).toContainText("Pour le goûter");
  await expect(page.getByRole("main")).toContainText("farine");
  await expect(page.getByRole("main")).toContainText("Cuire à la poêle");

  await page.reload();
  await editItem(page);
  await expect(page.getByLabel(selectors.fieldNotes)).toHaveValue("Pour le goûter");
  await expect(ingredientRows.nth(0).getByLabel(t("field.quantity"))).toHaveValue("250 g");
  await expect(ingredientRows.nth(0).getByLabel(t("field.name"))).toHaveValue("farine");
  await expect(stepFields.nth(0)).toHaveValue("Mélanger la pâte");
  await expect(stepFields.nth(1)).toHaveValue("Cuire à la poêle");
});

test("deletes an item and restores it with Undo", async ({ page }) => {
  await signIn(page);
  const title = "Amélie";
  await addItem(page, "movie", title);
  await openList(page, "movies");
  await openItem(page, title);

  await page.getByTestId("detail-delete").click();
  await expect(page.getByText(selectors.itemDeleted)).toBeVisible();
  await locators.undoButton(page).click();
  await expect(page.getByText(selectors.itemDeleted)).toBeHidden();

  await page.goto(listPath("movies"));
  await expect(locators.itemLink(page, title)).toBeVisible();
});
