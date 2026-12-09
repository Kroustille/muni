import { expect, test } from "@playwright/test";
import { quickAdd, signIn, t } from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

test.describe("books lookup failure (mobile)", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("an unknown ISBN says so and keeps the title-only add", async ({ page }) => {
    await page.route("**/api/books/lookup*", async (route) => {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: '{"error":"not_found"}',
      });
    });

    await signIn(page);
    await page.goto("/lists/books");
    await page.getByTestId("nav-quick-add").click();
    await expect(quickAdd.chip(page, "book")).toHaveAttribute("aria-pressed", "true");
    await expect(
      quickAdd.sheet(page).getByRole("button", { name: t("quickAdd.scan") }),
    ).toBeVisible();

    const lookup = page.waitForRequest((req) => req.url().includes("/api/books/lookup"));
    await quickAdd.input(page).fill("9782070612758");
    await lookup;
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.isbnNotFound"), {
      timeout: 10_000,
    });
    await expect(quickAdd.manualRow(page, "book")).toBeVisible();
  });
});
