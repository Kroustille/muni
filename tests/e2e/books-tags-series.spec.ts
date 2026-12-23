import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import {
  addItem,
  addItemAndComplete,
  listPath,
  locators,
  setItemFields,
  signIn,
} from "./list-helpers";
import { openFilters } from "./list-row-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("books tags and series filters", () => {
  test("assign tag and series then filter list", async ({ page }) => {
    await signIn(page);
    await page.goto(listPath("books"));

    const titleA = `Tag Series A ${Date.now()}`;
    const titleB = `Tag Series B ${Date.now()}`;

    // Quick-add takes the title; tags and series are filled in through « Compléter ».
    await addItemAndComplete(page, "book", titleA);
    await setItemFields(page, { tags: ["e2e-tag"], series: { name: "e2e-series" } });

    await page.goto(listPath("books"));
    await addItem(page, "book", titleB);
    await expect(locators.itemLink(page, titleA)).toBeVisible({ timeout: 15_000 });
    await expect(locators.itemLink(page, titleB)).toBeVisible({ timeout: 15_000 });

    // Tags and séries live in the « Filtres » sheet.
    let filters = await openFilters(page);
    await filters.getByRole("button", { name: "e2e-tag" }).click();
    await filters.getByRole("button", { name: t("list.filters.apply") }).click();
    await expect(locators.itemLink(page, titleA)).toBeVisible();
    await expect(locators.itemLink(page, titleB)).toHaveCount(0);

    filters = await openFilters(page);
    await filters.getByRole("button", { name: t("list.filters.reset") }).click();
    await filters.getByRole("button", { name: "e2e-series" }).click();
    await filters.getByRole("button", { name: t("list.filters.apply") }).click();
    await expect(locators.itemLink(page, titleA)).toBeVisible();
    await expect(locators.itemLink(page, titleB)).toHaveCount(0);
  });
});
