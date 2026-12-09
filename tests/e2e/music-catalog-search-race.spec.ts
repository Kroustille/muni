import { expect, test } from "@playwright/test";
import { fillQuickAdd, locators, quickAdd, signIn, t } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const isSlowQuery = (url: string): boolean => new URL(url).searchParams.get("q") === "get";

test.describe("music track catalog search ordering", () => {
  test("a slow response for an earlier query does not overwrite newer results", async ({
    page,
  }) => {
    let slowDone!: () => void;
    const slowHandled = new Promise<void>((resolve) => {
      slowDone = resolve;
    });
    await page.route("**/api/music/artists/search*", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: '{"results":[]}' }),
    );
    await page.route("**/api/music/tracks/search*", async (route) => {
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
    await locators.quickAddButton(page).click();
    await expect(quickAdd.chip(page, "music")).toHaveAttribute("aria-pressed", "true");

    const slowRequest = page.waitForRequest(
      (req) => req.url().includes("/api/music/tracks/search") && isSlowQuery(req.url()),
      { timeout: 15_000 },
    );
    await fillQuickAdd(page, "get");
    await slowRequest;

    await fillQuickAdd(page, "get lucky");
    const result = quickAdd
      .catalogRows(page, "music_track")
      .filter({ hasText: "Daft Punk feat. Pharrell Williams" });
    await expect(result).toBeVisible({ timeout: 10_000 });

    await slowHandled;
    // Let React apply whatever the stale response would have set.
    await page.waitForTimeout(300);
    await expect(result).toBeVisible();
    await expect(quickAdd.sheet(page).getByText(t("quickAdd.noCatalogResult"))).toHaveCount(0);
  });
});
