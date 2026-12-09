import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, addItemAndComplete, locators, openList, saveItem, signIn } from "./list-helpers";
import { openFilters } from "./list-row-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("books discovery filters", () => {
  test("filter by mood and tag", async ({ page }) => {
    await signIn(page);
    await openList(page, "books");

    const tagged = `Discovery Mood ${Date.now()}`;
    const other = `Discovery Other ${Date.now()}`;

    // Quick-add takes the title; tag and mood are filled in through « Compléter ».
    await addItemAndComplete(page, "book", tagged);
    await page.getByLabel(t("books.tags.add")).fill("disc-tag");
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await page.getByLabel(t("books.discovery.mood")).selectOption(t("books.mood.joyeux"));
    await saveItem(page);
    await expect(page.getByTestId("detail-information")).toContainText(t("books.mood.joyeux"));
    await openList(page, "books");
    await addItem(page, "book", other);
    await expect(locators.itemLink(page, tagged)).toBeVisible({ timeout: 15_000 });

    // One « Filtres » sheet: mood and tag chips, then « Voir les résultats ».
    const filters = await openFilters(page);
    await filters
      .getByRole("group", { name: t("books.discovery.mood") })
      .getByRole("button", { name: t("books.mood.joyeux") })
      .click();
    await filters.getByRole("button", { name: "disc-tag" }).click();
    await filters.getByRole("button", { name: t("list.filters.apply") }).click();
    await expect(filters).toHaveCount(0);

    await expect(page.getByTestId("list-filters")).toHaveText(
      t("list.filters.count").replace("{count}", "2"),
    );
    await expect(locators.itemLink(page, tagged)).toBeVisible();
    await expect(locators.itemLink(page, other)).toHaveCount(0);
  });
});
