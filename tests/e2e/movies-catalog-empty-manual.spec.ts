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

test.describe("movies catalog empty search", () => {
  test("quick-add title-only path when catalog search returns no hits", async ({ page }) => {
    await page.route("**/api/movies/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [] }),
      });
    });

    await signIn(page);
    await openList(page, "movies");
    const title = `Film absent ${Date.now()}`;

    await openQuickAdd(page, "movie");
    await fillQuickAdd(page, title);
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.noCatalogResult"), {
      timeout: 10_000,
    });
    await expect(quickAdd.manualRow(page, "movie")).toContainText(`Film « ${title} » sans fiche`);
    await tapQuickAddManualRow(page);
    await closeQuickAdd(page);
    await expect(locators.itemLink(page, title).first()).toBeVisible({ timeout: 15_000 });
  });

  test("quick-add title-only path when the catalog search fails", async ({ page }) => {
    await page.route("**/api/movies/search*", async (route) => {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "provider_error" }),
      });
    });

    await signIn(page);
    const title = `Film hors catalogue ${Date.now()}`;

    await openQuickAdd(page, "movie");
    await fillQuickAdd(page, title);
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.unavailable"), {
      timeout: 10_000,
    });
    await expect(quickAdd.manualRow(page, "movie")).toContainText(`Film « ${title} » sans fiche`);
  });
});
