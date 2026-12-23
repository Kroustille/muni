import { expect, test, type Locator } from "@playwright/test";
import {
  addItemAndComplete,
  closeQuickAdd,
  expectItemFields,
  fillQuickAdd,
  locators,
  openList,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  setItemFields,
  signIn,
  submitQuickAdd,
} from "./list-helpers";

async function tap(locator: Locator, taps: { count: number }): Promise<void> {
  taps.count += 1;
  await locator.click();
}

test("quick add opens on « Tout » again after a dismissed chip choice", async ({ page }) => {
  await signIn(page);
  await locators.quickAddButton(page).click();
  await quickAdd.chip(page, "book").click();
  await expect(quickAdd.chip(page, "book")).toHaveAttribute("aria-pressed", "true");
  await fillQuickAdd(page, "Dune");
  await closeQuickAdd(page);
  await locators.quickAddButton(page).click();
  await expect(quickAdd.chip(page, "all")).toHaveAttribute("aria-pressed", "true");
  await expect(quickAdd.input(page)).toHaveValue("");
});

test("adds one item of each type by title and shows it in its list", async ({ page }) => {
  await signIn(page);
  const cases = [
    { kind: "shopping", list: "shopping", title: "Beurre" },
    { kind: "book", list: "books", title: "Bel-Ami" },
    { kind: "movie", list: "movies", title: "Amélie" },
    { kind: "recipe", list: "recipes", title: "Crêpes" },
  ] as const;
  for (const { kind, list, title } of cases) {
    await openQuickAdd(page, kind);
    await fillQuickAdd(page, title);
    await submitQuickAdd(page);
    await openList(page, list);
    await expect(locators.listRow(page, title).first()).toBeVisible();
  }
});

test("title-only quick add leaves optional text fields empty on the item form", async ({
  page,
}) => {
  await signIn(page);
  await addItemAndComplete(page, "book", "1984");
  await expectItemFields(page, { author: "", recommendedBy: "", notes: "" });
});

test("a whitespace-only title offers nothing to add", async ({ page }) => {
  await signIn(page);
  await openQuickAdd(page, "book");
  await fillQuickAdd(page, "   ");
  await expect(quickAdd.rows(page)).toHaveCount(0);
});

test('suggests past "recommended by" names on the item form', async ({ page }) => {
  await signIn(page);
  const name = "Marie Dupont";
  await addItemAndComplete(page, "book", "Dune");
  await setItemFields(page, { recommendedBy: name });

  await page.goto("/");
  await addItemAndComplete(page, "book", "Le Petit Prince");
  await setItemFields(page, { recommendedBy: { search: "Mar", pick: name } });
});

test("saves an offline add and shows it in the list immediately", async ({ page, context }) => {
  await signIn(page);
  await openList(page, "shopping");
  const title = "Lait";
  await context.setOffline(true);
  await openQuickAdd(page, "shopping");
  await fillQuickAdd(page, title);
  await submitQuickAdd(page);
  await expect(locators.listRow(page, title).first()).toBeVisible();
});

test("adds a film by title in two taps plus typing", async ({ page }) => {
  await signIn(page);
  const taps = { count: 0 };
  await tap(locators.quickAddButton(page), taps);
  await fillQuickAdd(page, "Interstellar");
  const row = quickAdd.manualRow(page, "movie");
  await tap(quickAddAddButton(row), taps);
  await expect(row).toHaveAttribute("data-state", "added");
  expect(taps.count).toBeLessThanOrEqual(2);
  await closeQuickAdd(page);
  await openList(page, "movies");
  await expect(locators.listRow(page, "Interstellar").first()).toBeVisible();
});
