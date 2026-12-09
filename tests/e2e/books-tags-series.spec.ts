import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import {
  addItem,
  addItemAndComplete,
  listPath,
  locators,
  saveItem,
  selectors,
  signIn,
} from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("books tags and series filters", () => {
  test("assign tag and series then filter list", async ({ page }) => {
    await signIn(page);
    await page.goto(listPath("books"));

    const titleA = `Tag Series A ${Date.now()}`;
    const titleB = `Tag Series B ${Date.now()}`;

    // Quick-add takes the title; tags and series are filled in through « Compléter ».
    await addItemAndComplete(page, "book", titleA);
    await page.getByLabel(t("books.tags.add")).fill("e2e-tag");
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await page.getByLabel(t("books.series.name")).fill("e2e-series");
    await saveItem(page);

    await page.goto(listPath("books"));
    await addItem(page, "book", titleB);
    await expect(locators.itemLink(page, titleA)).toBeVisible({ timeout: 15_000 });
    await expect(locators.itemLink(page, titleB)).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "e2e-tag" }).click();
    await expect(locators.itemLink(page, titleA)).toBeVisible();
    await expect(locators.itemLink(page, titleB)).toHaveCount(0);

    await page.getByRole("button", { name: selectors.statusAll }).first().click();
    await page.getByRole("button", { name: "e2e-series" }).click();
    await expect(locators.itemLink(page, titleA)).toBeVisible();
    await expect(locators.itemLink(page, titleB)).toHaveCount(0);
  });
});
