import { expect, test } from "@playwright/test";
import { addItem, locators, openList, selectors, signIn } from "./list-helpers";
import { deleteRow, row, swipeRow } from "./list-row-helpers";

test("deletes a recipe row with undo", async ({ page }) => {
  await signIn(page);
  const title = "Tarte aux pommes";
  await addItem(page, "recipe", title);
  await openList(page, "recipes");
  // No per-row « Supprimer » button any more: the row « Actions » sheet (or a swipe left).
  await expect(
    page.getByRole("button", { name: selectors.actionDelete, exact: true }),
  ).toHaveCount(0);
  await deleteRow(page, title);
  await expect(page.getByText(selectors.itemDeleted)).toBeVisible();
  await expect(locators.itemLink(page, title)).toHaveCount(0);
  await locators.undoButton(page).click();
  await expect(locators.itemLink(page, title)).toBeVisible();
});

test("deletes a recipe row with a swipe left, with undo", async ({ page }) => {
  await signIn(page);
  const title = "Gratin dauphinois";
  await addItem(page, "recipe", title);
  await openList(page, "recipes");
  await swipeRow(row(page, title), "left");
  await expect(page.getByText(selectors.itemDeleted)).toBeVisible();
  await expect(locators.itemLink(page, title)).toHaveCount(0);
  await locators.undoButton(page).click();
  await expect(locators.itemLink(page, title)).toBeVisible();
});
