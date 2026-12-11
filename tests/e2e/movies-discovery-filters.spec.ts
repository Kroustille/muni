import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, addItemAndComplete, listPath, locators, saveItem, signIn } from "./list-helpers";
import { openFilters } from "./list-row-helpers";
import { recommendedByLabel } from "../../src/components/fields/labels";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("movies discovery filters", () => {
  test("filter by mood and tag", async ({ page }) => {
    await signIn(page);
    await page.goto(listPath("movies"));

    const tagged = `Movie Discovery ${Date.now()}`;
    const other = `Movie Other ${Date.now()}`;

    // Quick-add takes the title; tag and mood are filled in through « Compléter ».
    await addItemAndComplete(page, "movie", tagged);
    // The recommender label on films too (018), read through the shared helper.
    await expect(page.getByLabel(recommendedByLabel(), { exact: true })).toBeVisible();
    await page.getByLabel(t("books.tags.add")).fill("movie-disc-tag");
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await page.getByLabel(t("movies.discovery.mood")).selectOption(t("books.mood.joyeux"));
    await saveItem(page);

    await page.goto(listPath("movies"));
    await addItem(page, "movie", other);
    await expect(locators.itemLink(page, tagged)).toBeVisible({ timeout: 15_000 });

    // One « Filtres » sheet: mood and tag chips, then « Voir les résultats ».
    const filters = await openFilters(page);
    await filters
      .getByRole("group", { name: t("books.discovery.mood") })
      .getByRole("button", { name: t("books.mood.joyeux") })
      .click();
    await filters.getByRole("button", { name: "movie-disc-tag" }).click();
    await filters.getByRole("button", { name: t("list.filters.apply") }).click();
    await expect(filters).toHaveCount(0);

    await expect(page.getByTestId("list-filters")).toHaveText(
      t("list.filters.count").replace("{count}", "2"),
    );
    await expect(locators.itemLink(page, tagged)).toBeVisible();
    await expect(locators.itemLink(page, other)).toHaveCount(0);
  });
});
