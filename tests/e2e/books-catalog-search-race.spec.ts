import { expect, test } from "@playwright/test";
import { fillQuickAdd, openList, openQuickAdd, quickAdd, signIn, t } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const isSlowQuery = (url: string): boolean => new URL(url).searchParams.get("q") === "petit";

test.describe("books catalog search ordering", () => {
  test("a slow response for an earlier query does not overwrite newer results", async ({
    page,
  }) => {
    let slowDone!: () => void;
    const slowHandled = new Promise<void>((resolve) => {
      slowDone = resolve;
    });
    await page.route("**/api/books/search*", async (route) => {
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
            { isbn: "9782070612758", title: "Le Petit Prince", author: "Antoine de Saint-Exupéry" },
          ],
        }),
      });
    });

    await signIn(page);
    await openList(page, "books");
    await openQuickAdd(page, "book");

    const slowRequest = page.waitForRequest(
      (req) => req.url().includes("/api/books/search") && isSlowQuery(req.url()),
      { timeout: 15_000 },
    );
    await fillQuickAdd(page, "petit");
    await slowRequest;

    await fillQuickAdd(page, "petit prince");
    const result = quickAdd.catalogRows(page, "book").filter({ hasText: "Le Petit Prince" });
    await expect(result).toBeVisible({ timeout: 10_000 });

    await slowHandled;
    // Let React apply whatever the stale response would have set.
    await page.waitForTimeout(300);
    await expect(result).toBeVisible();
    await expect(quickAdd.sheet(page).getByText(t("quickAdd.noCatalogResult"))).toHaveCount(0);
  });
});
