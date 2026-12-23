import { expect, test } from "@playwright/test";
import {
  addItem,
  expectItemFields,
  locators,
  openItem,
  setItemFields,
  signIn,
} from "./list-helpers";

test.describe("movies tags and franchise filters", () => {
  test("assign tag and franchise on detail", async ({ page }) => {
    await signIn(page);
    await page.goto("/lists/movies");

    const title = `Tag Franchise ${Date.now()}`;

    await addItem(page, "movie", title);
    await expect(locators.itemLink(page, title)).toBeVisible({ timeout: 15_000 });

    await openItem(page, title);
    await setItemFields(page, { tags: ["ciné-tag"], saga: { name: "Ma saga", order: 2 } });
    await expect(page.getByTestId("detail-information")).toContainText("Ma saga · n° 2");
    await page.reload();
    await expectItemFields(page, { saga: { name: "Ma saga", order: 2 } });
  });
});
