import { expect, test } from "@playwright/test";
import {
  closeQuickAdd,
  fillQuickAdd,
  locators,
  openList,
  openQuickAdd,
  quickAdd,
  signIn,
  t,
  tapQuickAddManualRow,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

test.describe("books catalog empty search", () => {
  test("offers a title-only add without nested forms when Open Library returns no hits", async ({
    page,
  }) => {
    await page.route("**/api/books/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [] }),
      });
    });

    await signIn(page);
    await openList(page, "books");
    await openQuickAdd(page, "book");
    await fillQuickAdd(page, "L'Étranger");
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.noCatalogResult"), {
      timeout: 10_000,
    });
    await expect(quickAdd.manualRow(page, "book")).toContainText("Livre « L'Étranger » sans fiche");
    expect(await page.evaluate(() => document.querySelectorAll("form form").length)).toBe(0);

    await tapQuickAddManualRow(page);
    await closeQuickAdd(page);
    await expect(locators.itemLink(page, "L'Étranger").first()).toBeVisible({ timeout: 10_000 });
  });

  test("keeps the title-only add when the catalog search fails", async ({ page }) => {
    await page.route("**/api/books/search*", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "provider_error" }),
      });
    });

    await signIn(page);
    await openList(page, "books");
    await openQuickAdd(page, "book");
    await fillQuickAdd(page, "L'Anomalie");
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.unavailable"), {
      timeout: 10_000,
    });
    await expect(quickAdd.manualRow(page, "book")).toContainText("Livre « L'Anomalie » sans fiche");
  });
});
