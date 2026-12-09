import { expect, test, type Page } from "@playwright/test";
import {
  addItemAndComplete,
  fillQuickAdd,
  openQuickAdd,
  quickAdd,
  signIn,
  t,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

async function assertNoNestedForms(page: Page): Promise<void> {
  const nestedCount = await page.evaluate(() => document.querySelectorAll("form form").length);
  expect(nestedCount).toBe(0);
}

test.describe("quick-add nested forms guardrail", () => {
  test("the sheet with catalog results has no nested forms", async ({ page }) => {
    await page.route("**/api/books/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [{ isbn: "9782070612758", title: "Le Petit Prince" }] }),
      }),
    );
    await signIn(page);
    await openQuickAdd(page, "book");
    await fillQuickAdd(page, "petit prince");
    await expect(quickAdd.catalogRows(page, "book")).toHaveCount(1);
    await assertNoNestedForms(page);
  });

  test("recipe ingredients are added through « Compléter » in the item form", async ({ page }) => {
    await signIn(page);
    await addItemAndComplete(page, "recipe", "Crêpes");
    await expect(page.getByRole("button", { name: t("action.addIngredient") })).toBeVisible();
    await assertNoNestedForms(page);
  });
});
