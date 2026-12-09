import { expect, test, type Locator } from "@playwright/test";
import {
  addItemAndComplete,
  closeQuickAdd,
  fillQuickAdd,
  locators,
  mailpitUrl,
  openList,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  saveItem,
  signIn,
  submitQuickAdd,
  t,
} from "./list-helpers";

/** French accessible names of the item form reached through « Compléter ». */
const selectors = {
  fieldAuthor: t("field.author"),
  fieldRecommendedBy: t("field.recommendedBy"),
  fieldNotes: t("field.notes"),
};

const form = {
  author: (page: import("@playwright/test").Page) => page.getByLabel(selectors.fieldAuthor),
  recommendedBy: (page: import("@playwright/test").Page) =>
    page.getByLabel(selectors.fieldRecommendedBy),
  notes: (page: import("@playwright/test").Page) => page.getByLabel(selectors.fieldNotes),
  suggestion: (page: import("@playwright/test").Page, name: string) =>
    page.getByRole("option", { name }),
};

async function tap(locator: Locator, taps: { count: number }): Promise<void> {
  taps.count += 1;
  await locator.click();
}

test.beforeEach(async ({ request }) => {
  await request.delete(`${mailpitUrl}/api/v1/messages`).catch(() => undefined);
});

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
  await expect(form.author(page)).toHaveValue("");
  await expect(form.recommendedBy(page)).toHaveValue("");
  await expect(form.notes(page)).toHaveValue("");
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
  await form.recommendedBy(page).fill(name);
  await saveItem(page);

  await page.goto("/");
  await addItemAndComplete(page, "book", "Le Petit Prince");
  await form.recommendedBy(page).fill("Mar");
  await expect(form.suggestion(page, name)).toBeVisible();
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
