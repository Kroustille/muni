import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { openList, signIn } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const t = (key: keyof typeof fr): string => fr[key];

const isSlowQuery = (url: string): boolean => new URL(url).searchParams.get("q") === "dune";

test.describe("movies catalog search ordering", () => {
  test("a slow response for an earlier query does not overwrite newer results", async ({
    page,
  }) => {
    await page.route("**/api/movies/search*", async (route) => {
      if (isSlowQuery(route.request().url())) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ results: [] }),
        });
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
    await page.getByRole("button", { name: t("movies.catalog.search") }).click();
    const field = page.getByLabel(t("movies.catalog.search.placeholder"));

    const slowRequest = page.waitForRequest(
      (req) => req.url().includes("/api/movies/search") && isSlowQuery(req.url()),
      { timeout: 15_000 },
    );
    await field.fill("dune");
    await slowRequest;
    const slowResponse = page.waitForResponse(
      (res) => res.url().includes("/api/movies/search") && isSlowQuery(res.url()),
      { timeout: 15_000 },
    );

    await field.fill("dune deuxième partie");
    const result = page.getByRole("listitem").filter({ hasText: "Dune : Deuxième partie" });
    await expect(result).toBeVisible({ timeout: 10_000 });

    await slowResponse;
    // Let React apply whatever the stale response would have set.
    await page.waitForTimeout(300);
    await expect(result).toBeVisible();
    await expect(page.getByText(t("movies.catalog.empty"))).toHaveCount(0);
  });
});
