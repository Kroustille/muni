import { expect, test, type Browser, type Page } from "@playwright/test";

import { recommendedByLabel, recommenderLabel } from "../../src/components/fields/labels";
import {
  closeQuickAdd,
  editItem,
  fillQuickAdd,
  openItem,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  readLocalItem,
  saveItem,
  signIn,
  t,
  tapQuickAddManualRow,
} from "./list-helpers";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { openListTab, openRowActions, row, rows, seedItems, swipeRow } from "./list-row-helpers";

/** 018 Livres envies, the MVP: the mention, the recommender, the « Pas chez moi » tab, « Je l'ai ». */

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const gotItToast = (title: string) => t("books.wishlist.gotItToast").replace("{title}", title);

async function mockBookCatalog(
  page: Page,
  hit: { isbn: string; title: string; author: string },
): Promise<void> {
  await page.route("**/api/books/search*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: [hit] }),
    }),
  );
  await page.route("**/api/books/lookup*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(hit) }),
  );
}

async function openBooks(page: Page): Promise<void> {
  await page.goto("/lists/books");
  await expect(page.getByRole("heading", { level: 1, name: t("list.books") })).toBeVisible();
}

/** The same account on a second device: same session, empty device store, then a sync. */
async function secondDevice(browser: Browser, page: Page): Promise<Page> {
  const storageState = await page.context().storageState();
  const context = await browser.newContext({ storageState, serviceWorkers: "block" });
  return context.newPage();
}

test("a recommended book is noted « Pas encore chez moi » with who recommended it, offline too", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  // « Camille » already recommended a film: the field suggests her name.
  await seedItems(page, [
    { type: "movie", title: "Past Lives", status: "to_watch", recommendedBy: "Camille" },
    { type: "book", title: "La Horde du Contrevent", status: "read", author: "Alain Damasio" },
  ]);
  await mockBookCatalog(page, {
    isbn: "9782378803759",
    title: "Veiller sur elle",
    author: "Jean-Baptiste Andrea",
  });
  await openBooks(page);

  // Catalog hit → added → « Pas encore chez moi » in one tap (SC-001).
  await openQuickAdd(page, "book");
  await fillQuickAdd(page, "Veiller sur elle");
  const hit = quickAdd.catalogRows(page, "book").filter({ hasText: "Jean-Baptiste Andrea" });
  await expect(hit).toBeVisible({ timeout: 10_000 });
  await quickAddAddButton(hit).click();
  await expect(hit).toHaveAttribute("data-state", "added");
  const notOwned = hit.getByTestId("quick-add-not-owned");
  await notOwned.click();
  await expect(notOwned).toHaveAttribute("aria-pressed", "true");
  // Listed under « Déjà chez toi » too, but without a « Je l'ai » next to the chip just tapped.
  await expect(quickAdd.sheet(page).locator("[data-local=book]")).toContainText(
    t("books.wishlist.notOwned"),
  );
  await expect(quickAdd.sheet(page).getByTestId("quick-add-got-it")).toHaveCount(0);

  // The recommender button → « cam » → the « Camille » suggestion saves at once.
  await hit.getByTestId("quick-add-recommended-by-open").click();
  await hit.getByTestId("quick-add-recommended-by").fill("cam");
  await hit.getByRole("option", { name: "Camille", exact: true }).click();
  await expect(hit.getByTestId("quick-add-recommended-by-open")).toHaveText(
    recommenderLabel("Camille"),
  );

  // A title-only book, marked while offline.
  await context.setOffline(true);
  await fillQuickAdd(page, "Le Mage du Kremlin");
  const manual = await tapQuickAddManualRow(page);
  await manual.getByTestId("quick-add-not-owned").click();
  await expect(manual.getByTestId("quick-add-not-owned")).toHaveAttribute("aria-pressed", "true");
  await closeQuickAdd(page);
  await context.setOffline(false);

  // Both kept after a reload, the status untouched.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: t("list.books") })).toBeVisible();
  await openListTab(page, "not_owned");
  await expect(row(page, "Veiller sur elle")).toContainText(recommenderLabel("Camille"));
  await expect(row(page, "Le Mage du Kremlin")).toBeVisible();
  // 017: the recommender is a person; the text field stays empty.
  expect(await readLocalItem(page, "Veiller sur elle")).toMatchObject({
    notOwned: true,
    recommendedBy: null,
    recommendedByPersonId: expect.any(String),
    status: "to_read",
  });
  expect(await readLocalItem(page, "Le Mage du Kremlin")).toMatchObject({
    notOwned: true,
    status: "to_read",
  });

  // Detail: the chip next to « À lire » and the recommender line under the author.
  await openItem(page, "Veiller sur elle");
  await expect(page.getByTestId("detail-status-chip")).toHaveText(t("status.to_read"));
  await expect(page.getByTestId("detail-not-owned")).toHaveText(t("books.wishlist.notOwned"));
  await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Camille"));
  await expectNoSeriousA11yViolations(page);

  // Edit form: the recommender sits in « L'essentiel »; the switch on a « Lu » book keeps « Lu ».
  await editItem(page);
  const essentials = page.getByRole("region", { name: t("detail.section.essentials") });
  await expect(essentials.getByLabel(recommendedByLabel(), { exact: true })).toHaveValue("Camille");
  await expect(essentials.getByTestId("edit-not-owned")).toHaveAttribute("aria-checked", "true");
  await expectNoSeriousA11yViolations(page, { include: "main" });
  await expect(
    page
      .getByRole("region", { name: t("detail.section.shelving") })
      .getByLabel(recommendedByLabel(), { exact: true }),
  ).toHaveCount(0);

  await openBooks(page);
  await openListTab(page, "read");
  await openItem(page, "La Horde du Contrevent", { edit: true });
  const toggle = page.getByTestId("edit-not-owned");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await saveItem(page);
  await expect(page.getByTestId("detail-status-chip")).toHaveText(t("status.read"));
  await expect(page.getByTestId("detail-not-owned")).toBeVisible();
  expect(await readLocalItem(page, "La Horde du Contrevent")).toMatchObject({
    notOwned: true,
    status: "read",
  });

  // Another device of the same account sees the mention after sync.
  const other = await secondDevice(browser, page);
  await expect(async () => {
    await openBooks(other);
    await openListTab(other, "not_owned");
    await expect(row(other, "Veiller sur elle")).toContainText(recommenderLabel("Camille"), {
      timeout: 2_000,
    });
    await expect(row(other, "Le Mage du Kremlin")).toBeVisible({ timeout: 2_000 });
    await expect(row(other, "La Horde du Contrevent")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await other.context().close();
});

test("« Pas chez moi » lists the books to get, and « Je l'ai » takes one out in one gesture", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  await seedItems(page, [
    {
      type: "book",
      title: "Veiller sur elle",
      author: "Jean-Baptiste Andrea",
      status: "to_read",
      notOwned: true,
      recommendedBy: "Camille",
    },
    { type: "book", title: "Le Mage du Kremlin", status: "read", notOwned: true },
    {
      type: "book",
      title: "Tenir debout",
      author: "Mélissa Da Costa",
      status: "reading",
      notOwned: true,
      isbn: "9782378803759",
    },
    { type: "book", title: "Dune", status: "to_read" },
    { type: "book", title: "Bel-Ami", status: "read" },
  ]);
  await mockBookCatalog(page, {
    isbn: "9782378803759",
    title: "Tenir debout",
    author: "Mélissa Da Costa",
  });
  await openBooks(page);

  // Exactly the three books to get, whatever their status, with who recommended them.
  await openListTab(page, "not_owned");
  await expect(rows(page)).toHaveCount(3);
  await expect(row(page, "Veiller sur elle")).toContainText(recommenderLabel("Camille"));
  await expect(row(page, "Dune")).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);

  // Offline: swipe right « Je l'ai », « Annuler » brings it back, then for good.
  await context.setOffline(true);
  await swipeRow(row(page, "Veiller sur elle"), "right");
  await expect(
    page.getByRole("status").filter({ hasText: gotItToast("Veiller sur elle") }),
  ).toBeVisible();
  await expect(row(page, "Veiller sur elle")).toHaveCount(0);
  await page.getByRole("button", { name: t("action.cancel"), exact: true }).click();
  await expect(row(page, "Veiller sur elle")).toBeVisible();
  await swipeRow(row(page, "Veiller sur elle"), "right");
  await expect(row(page, "Veiller sur elle")).toHaveCount(0);
  // The recommender stays (017: the person the seeded text became).
  expect(await readLocalItem(page, "Veiller sur elle")).toMatchObject({
    notOwned: false,
    status: "to_read",
    recommendedBy: null,
    recommendedByPersonId: expect.any(String),
  });

  // The row action sheet marks another book, from any tab.
  await openListTab(page, "all");
  const sheet = await openRowActions(page, "Dune");
  await sheet.getByTestId("row-action-not-owned").click();
  await expect(sheet).toHaveCount(0);
  await openListTab(page, "not_owned");
  await expect(row(page, "Dune")).toBeVisible();
  await context.setOffline(false);

  // Detail « Je l'ai » (the tap itself offline): the chip leaves, « Lu » stays.
  await openItem(page, "Le Mage du Kremlin");
  await context.setOffline(true);
  await page.getByTestId("detail-got-it").click();
  await expect(page.getByTestId("detail-not-owned")).toHaveCount(0);
  await expect(page.getByTestId("detail-got-it")).toHaveCount(0);
  await expect(page.getByTestId("detail-status-chip")).toHaveText(t("status.read"));
  expect(await readLocalItem(page, "Le Mage du Kremlin")).toMatchObject({
    notOwned: false,
    status: "read",
  });
  await context.setOffline(false);

  // At the bookshop: the scanned ISBN finds the book, « Je l'ai » in one tap.
  await openBooks(page);
  await openQuickAdd(page, "book");
  await fillQuickAdd(page, "9782378803759");
  const existing = quickAdd.catalogRows(page, "book").filter({ hasText: "Tenir debout" });
  await expect(existing).toHaveAttribute("data-state", "exists", { timeout: 10_000 });
  await expect(existing).toContainText(t("books.wishlist.notOwned"));
  await existing.getByTestId("quick-add-got-it").click();
  await expect(existing).toContainText(t("quickAdd.exists"));
  await expect(existing.getByTestId("quick-add-got-it")).toHaveCount(0);
  await expect(
    quickAdd
      .sheet(page)
      .getByRole("status")
      .filter({ hasText: gotItToast("Tenir debout") }),
  ).toHaveCount(1);
  await closeQuickAdd(page);
  expect(await readLocalItem(page, "Tenir debout")).toMatchObject({
    notOwned: false,
    status: "reading",
  });

  // Only « Dune » is left; once it is in, the calm empty state.
  await openListTab(page, "not_owned");
  await expect(rows(page)).toHaveCount(1);
  const dune = await openRowActions(page, "Dune");
  await dune.getByTestId("row-action-got-it").click();
  await expect(page.getByTestId("wishlist-empty")).toContainText(t("books.wishlist.empty"));

  // Everything done offline reached the account (SC-012).
  const other = await secondDevice(browser, page);
  await expect(async () => {
    await openBooks(other);
    await openListTab(other, "all");
    await expect(row(other, "Dune")).toBeVisible({ timeout: 2_000 });
    expect(await readLocalItem(other, "Veiller sur elle")).toMatchObject({ notOwned: false });
    expect(await readLocalItem(other, "Le Mage du Kremlin")).toMatchObject({
      notOwned: false,
      status: "read",
    });
    expect(await readLocalItem(other, "Dune")).toMatchObject({ notOwned: false });
  }).toPass({ timeout: 20_000 });
  await openListTab(other, "not_owned");
  await expect(other.getByTestId("wishlist-empty")).toBeVisible();
  await other.context().close();
});
