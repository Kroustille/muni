import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const t = (key: keyof typeof fr): string => fr[key];

const isSlowQuery = (url: string): boolean => new URL(url).searchParams.get("q") === "get";

test.describe("music track catalog search ordering", () => {
  test("a slow response for an earlier query does not overwrite newer results", async ({
    page,
  }) => {
    await page.route("**/api/music/tracks/search*", async (route) => {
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
              musicBrainzRecordingId: "744787e9-444c-4494-a544-7640dafc0e9d",
              title: "Get Lucky",
              artist: "Daft Punk feat. Pharrell Williams",
            },
          ],
        }),
      });
    });

    await signIn(page);
    await page.goto("/music/tracks");
    await page.getByRole("button", { name: t("music.catalog.search") }).click();
    const field = page.getByLabel(t("music.catalog.searchTracks.placeholder"));

    const slowRequest = page.waitForRequest(
      (req) => req.url().includes("/api/music/tracks/search") && isSlowQuery(req.url()),
      { timeout: 15_000 },
    );
    await field.fill("get");
    await slowRequest;
    const slowResponse = page.waitForResponse(
      (res) => res.url().includes("/api/music/tracks/search") && isSlowQuery(res.url()),
      { timeout: 15_000 },
    );

    await field.fill("get lucky");
    const result = page
      .getByRole("listitem")
      .filter({ hasText: "Daft Punk feat. Pharrell Williams" });
    await expect(result).toBeVisible({ timeout: 10_000 });

    await slowResponse;
    // Let React apply whatever the stale response would have set.
    await page.waitForTimeout(300);
    await expect(result).toBeVisible();
    await expect(page.getByText(t("music.catalog.empty"))).toHaveCount(0);
  });
});
