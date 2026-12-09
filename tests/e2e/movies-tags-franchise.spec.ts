import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, editItem, locators, openItem, saveItem, signIn } from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("movies tags and franchise filters", () => {
  test("assign tag and franchise on detail", async ({ page }) => {
    await signIn(page);
    await page.goto("/lists/movies");

    const title = `Tag Franchise ${Date.now()}`;

    await addItem(page, "movie", title);
    await expect(locators.itemLink(page, title)).toBeVisible({ timeout: 15_000 });

    await openItem(page, title, { edit: true });
    await page.getByLabel(t("books.tags.add")).fill("ciné-tag");
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await page.getByLabel(t("movies.franchise.name")).fill("Ma saga");
    await page.getByLabel(t("movies.franchise.order")).fill("2");
    await saveItem(page);
    await expect(page.getByTestId("detail-information")).toContainText("Ma saga · n° 2");
    await page.reload();
    await editItem(page);
    await expect(page.getByLabel(t("movies.franchise.name"))).toHaveValue("Ma saga");
    await expect(page.getByLabel(t("movies.franchise.order"))).toHaveValue("2");
  });
});
