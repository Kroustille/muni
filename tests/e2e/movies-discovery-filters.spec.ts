import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import {
  addItem,
  addItemAndComplete,
  listPath,
  locators,
  saveItem,
  signIn,
} from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("movies discovery filters", () => {
  test("filter by mood and tag", async ({ page }) => {
    await signIn(page);
    await page.goto(listPath("movies"));

    const tagged = `Movie Discovery ${Date.now()}`;
    const other = `Movie Other ${Date.now()}`;

    // Quick-add takes the title; tag and mood are filled in through « Compléter ».
    await addItemAndComplete(page, "movie", tagged);
    await page.getByLabel(t("books.tags.add")).fill("movie-disc-tag");
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await page.getByLabel(t("movies.discovery.mood")).selectOption(t("books.mood.joyeux"));
    await saveItem(page);

    await page.goto(listPath("movies"));
    await addItem(page, "movie", other);
    await expect(locators.itemLink(page, tagged)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: t("movies.discovery.filters") }).click();
    const filters = page.getByRole("dialog");
    await filters.getByLabel(t("movies.discovery.mood")).selectOption(t("books.mood.joyeux"));
    await filters.getByRole("button", { name: "movie-disc-tag" }).click();
    await filters.getByRole("button", { name: t("action.close") }).click();

    await expect(locators.itemLink(page, tagged)).toBeVisible();
    await expect(locators.itemLink(page, other)).toHaveCount(0);
  });
});
