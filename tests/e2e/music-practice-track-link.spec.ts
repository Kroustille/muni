import { expect, test } from "@playwright/test";
import { signIn, t } from "./list-helpers";

test.describe("music practice track link", () => {
  test("learning piece links a track of the library, for reference only", async ({ page }) => {
    await signIn(page);
    await page.goto("/music-practice/apprentissage");
    await page.getByTestId("piece-quick-add").fill("Piece ref");
    await page.getByTestId("piece-quick-add").press("Enter");
    await page.getByRole("link", { name: "Piece ref" }).click();
    await page.locator("[data-add=track]").click();
    await expect(page.getByTestId("track-sheet")).toContainText(
      t("musicPractice.trackLink.helper"),
    );
    await expect(page.getByTestId("track-link-search")).toBeVisible();
  });
});
