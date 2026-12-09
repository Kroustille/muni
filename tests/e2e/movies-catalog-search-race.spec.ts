import { expect, test } from "@playwright/test";
import { fillQuickAdd, openList, openQuickAdd, quickAdd, signIn, t } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const isSlowQuery = (url: string): boolean => new URL(url).searchParams.get("q") === "dune";

test.describe("movies catalog search ordering", () => {
  test("a slow response for an earlier query does not overwrite newer results", async ({
    page,
  }) => {
    let slowDone!: () => void;
    const slowHandled = new Promise<void>((resolve) => {
      slowDone = resolve;
    });
    await page.route("**/api/movies/search*", async (route) => {
      if (isSlowQuery(route.request().url())) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        // The newer query aborts this request; fulfilling it may then fail, which is fine.
        await route
          .fulfill({ status: 200, contentType: "application/json", body: '{"results":[]}' })
          .catch(() => undefined);
        slowDone();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            {
              wikidataId: "Q109228991",
              title: "Dune : Deuxième partie",
              releaseYear: 2024,
              imdbId: "tt15239678",
              mediaKind: "film",
            },
          ],
        }),
      });
    });

    await signIn(page);
    await openList(page, "movies");
    await openQuickAdd(page, "movie");

    const slowRequest = page.waitForRequest(
      (req) => req.url().includes("/api/movies/search") && isSlowQuery(req.url()),
      { timeout: 15_000 },
    );
    await fillQuickAdd(page, "dune");
    await slowRequest;

    await fillQuickAdd(page, "dune deuxième partie");
    const result = quickAdd
      .catalogRows(page, "movie")
      .filter({ hasText: "Dune : Deuxième partie" });
    await expect(result).toBeVisible({ timeout: 10_000 });

    await slowHandled;
    // Let React apply whatever the stale response would have set.
    await page.waitForTimeout(300);
    await expect(result).toBeVisible();
    await expect(quickAdd.sheet(page).getByText(t("quickAdd.noCatalogResult"))).toHaveCount(0);
  });
});
