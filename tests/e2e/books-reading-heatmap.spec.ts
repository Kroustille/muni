import { expect, test } from "@playwright/test";

import { addItem, openItem, openList, setItemFields, signIn, t } from "./list-helpers";

test.describe("book reading heatmap", () => {
  test("lights activity after pages read update", async ({ page }) => {
    await signIn(page);
    const title = "Les Misérables";
    await addItem(page, "book", title);
    await openList(page, "books");
    await openItem(page, title);

    await setItemFields(page, { status: "reading", page: 15 });

    await page.goto("/books/insights");
    await expect(page.getByTestId("reading-heatmap")).toBeVisible();
    await expect(
      page.getByTestId("reading-heatmap").locator("[data-active=true]").first(),
    ).toBeVisible();
  });
});
