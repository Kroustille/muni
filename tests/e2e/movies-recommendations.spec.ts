import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import {
  fillQuickAdd,
  listPath,
  openQuickAddType,
  quickAdd,
  saveItem,
  signIn,
  tapQuickAddManualRow,
} from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

/** Adds a film by title (optionally watched), then tags it through « Compléter ». */
async function addTaggedMovie(page: Page, title: string, status?: "watched"): Promise<void> {
  await page.goto(listPath("movies"));
  await openQuickAddType(page, "movie");
  await fillQuickAdd(page, title);
  const row = await tapQuickAddManualRow(page);
  if (status !== undefined) {
    await quickAdd.status(row, status).click();
    await expect(quickAdd.status(row, status)).toHaveAttribute("aria-selected", "true");
  }
  await quickAdd.complete(row).click();
  await expect(page).toHaveURL(/\/items\//);
  await page.getByLabel(t("books.tags.add")).fill("rec-pick");
  await page.getByRole("button", { name: t("books.tags.add") }).click();
  await saveItem(page);
}

test.describe("movies recommendations", () => {
  test("shows Pour toi when library has enough matches", async ({ page }) => {
    await signIn(page);

    const watchedTitle = `Rec Watched ${Date.now()}`;
    const pool = ["Rec A", "Rec B", "Rec C"].map(
      (label, index) => `${label} ${Date.now()}-${index}`,
    );

    await addTaggedMovie(page, watchedTitle, "watched");
    for (const title of pool) await addTaggedMovie(page, title);

    await page.goto(listPath("movies"));
    await expect(
      page.getByRole("heading", { name: t("movies.discovery.recommendations") }),
    ).toBeVisible({ timeout: 15_000 });
    for (const title of pool) {
      await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
    }
  });
});
