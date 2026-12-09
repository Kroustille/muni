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

test.describe("books title catalog search (desktop)", () => {
  test("a book found by title is saved with its full catalog record", async ({ page }) => {
    await page.route("**/api/books/search*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [{ isbn: "9782070368228", title: "1984", author: "George Orwell" }],
        }),
      });
    });

    await page.route("**/api/books/lookup*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          isbn: "9782070368228",
          title: "1984",
          author: "George Orwell",
          synopsis: "Dans un monde totalitaire.",
        }),
      });
    });

    await signIn(page);
    await openList(page, "books");
    await openQuickAdd(page, "book");
    const searched = page.waitForResponse(
      (res) => res.url().includes("/api/books/search") && res.ok(),
      { timeout: 15_000 },
    );
    await fillQuickAdd(page, "1984");
    await searched;

    const result = quickAdd.catalogRows(page, "book").filter({ hasText: "George Orwell" });
    await expect(result).toBeVisible({ timeout: 10_000 });
    await quickAddAddButton(result).click();
    await expect(result).toHaveAttribute("data-state", "added");
    await closeQuickAdd(page);

    expect(await readLocalItem(page, "1984")).toMatchObject({
      isbn: "9782070368228",
      author: "George Orwell",
      synopsis: "Dans un monde totalitaire.",
      status: "to_read",
    });
  });
});
