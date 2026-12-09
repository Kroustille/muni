import { expect, test } from "@playwright/test";
import {
  closeQuickAdd,
  fillQuickAdd,
  readLocalItem,
  openList,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  signIn,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

test.describe("movies catalog search", () => {
  test("a film found in the catalog is saved with its catalog detail", async ({ page }) => {
    await page.route("**/api/movies/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            {
              wikidataId: "Q193048",
              title: "Amélie",
              releaseYear: 2001,
              imdbId: "tt0211915",
              mediaKind: "film",
              catalogRating: 8.3,
            },
          ],
        }),
      });
    });

    await page.route("**/api/movies/entity*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          wikidataId: "Q193048",
          title: "Amélie",
          releaseYear: 2001,
          imdbId: "tt0211915",
          mediaKind: "film",
          catalogRating: 8.3,
          synopsis: "Amélie est une serveuse discrète.",
        }),
      });
    });

    await signIn(page);
    await openList(page, "movies");
    await openQuickAdd(page, "movie");
    await fillQuickAdd(page, "Amélie");
    const row = quickAdd.catalogRows(page, "movie").filter({ hasText: "Amélie" });
    await expect(row).toContainText("2001 · Film");
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added");
    await closeQuickAdd(page);

    expect(await readLocalItem(page, "Amélie")).toMatchObject({
      synopsis: "Amélie est une serveuse discrète.",
      imdbId: "tt0211915",
      releaseYear: 2001,
      status: "to_watch",
    });
  });
});
