import { expect, test } from "@playwright/test";

import fr from "../../src/i18n/fr.json";
import {
  closeQuickAdd,
  fillQuickAdd,
  listPath,
  openItem,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  signIn,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const t = (key: keyof typeof fr): string => fr[key];

test.describe("movie episode progress smoke", () => {
  test("marks épisode vu on série saved from mocked catalog", async ({ page }) => {
    await page.route("**/api/movies/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            {
              wikidataId: "Q23640",
              title: "Série Fixture",
              releaseYear: 2020,
              imdbId: "tt0944947",
              mediaKind: "series",
              catalogRating: 9,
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
          wikidataId: "Q23640",
          title: "Série Fixture",
          releaseYear: 2020,
          imdbId: "tt0944947",
          mediaKind: "series",
          catalogRating: 9,
          synopsis: "Résumé série.",
        }),
      });
    });

    await signIn(page);
    await page.goto(listPath("movies"));
    // Catalogue search lives in quick-add (016 US3).
    await openQuickAdd(page, "movie");
    await fillQuickAdd(page, "Série");
    const row = quickAdd.catalogRows(page, "movie").filter({ hasText: "Série Fixture" });
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added");
    await closeQuickAdd(page);
    await openItem(page, "Série Fixture");

    await expect(page.getByRole("heading", { name: t("movies.episodes.title") })).toBeVisible();
    const firstEpisode = page.getByRole("button", { name: "S1E1", exact: true });
    await expect(firstEpisode).toHaveAttribute("aria-pressed", "false");
    await firstEpisode.click();
    await expect(page.getByTestId("next-episode-banner")).toContainText("S1E2");
    await expect(page.getByTestId("detail-next-episode")).toContainText("S1E2");
    await page.reload();
    await expect(page.getByRole("button", { name: "S1E1", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
