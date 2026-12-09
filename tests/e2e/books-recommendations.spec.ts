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

/** Adds a book by title (optionally with a status), then tags it through « Compléter ». */
async function addTaggedBook(page: Page, title: string, status?: "read"): Promise<void> {
  await page.goto(listPath("books"));
  await openQuickAddType(page, "book");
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

test.describe("books recommendations", () => {
  test("shows Pour toi when library has enough matches", async ({ page }) => {
    await signIn(page);

    const readTitle = `Rec Read ${Date.now()}`;
    const pool = ["Rec A", "Rec B", "Rec C"].map(
      (label, index) => `${label} ${Date.now()}-${index}`,
    );

    await addTaggedBook(page, readTitle, "read");
    for (const title of pool) await addTaggedBook(page, title);

    await page.goto(listPath("books"));
    await expect(
      page.getByRole("heading", { name: t("books.discovery.recommendations") }),
    ).toBeVisible({
      timeout: 15_000,
    });
    for (const title of pool) {
      await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
    }
  });
});
