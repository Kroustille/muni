import { expect, test } from "@playwright/test";
import {
  closeQuickAdd,
  fillQuickAdd,
  locators,
  openList,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  signIn,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const HITS = [
  { isbn: "9782246831761", title: "Jacaranda", author: "Gaël Faye" },
  { isbn: "9782253194613", title: "Petit pays", author: "Gaël Faye" },
  { isbn: "9782070612758", title: "Le Petit Prince", author: "Antoine de Saint-Exupéry" },
];

test.describe("catalog multi-add books", () => {
  test("several catalog books are added one tap each without closing the sheet", async ({
    page,
  }) => {
    await page.route("**/api/books/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: HITS }),
      }),
    );
    // No detail record: each add falls back to the search hit.
    await page.route("**/api/books/lookup*", (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: '{"error":"not_found"}',
      }),
    );

    await signIn(page);
    await openList(page, "books");
    await openQuickAdd(page, "book");
    await fillQuickAdd(page, "gael faye");
    const rows = quickAdd.catalogRows(page, "book");
    await expect(rows).toHaveCount(3);
    for (const index of [0, 1]) {
      await quickAddAddButton(rows.nth(index)).click();
      await expect(rows.nth(index)).toHaveAttribute("data-state", "added");
    }
    await expect(rows.nth(2)).toHaveAttribute("data-state", "idle");
    await closeQuickAdd(page);

    await expect(locators.itemLink(page, "Jacaranda").first()).toBeVisible();
    await expect(locators.itemLink(page, "Petit pays").first()).toBeVisible();
    await expect(locators.itemLink(page, "Le Petit Prince")).toHaveCount(0);
  });
});
