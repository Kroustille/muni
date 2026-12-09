import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, signIn } from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("book quotes", () => {
  test("adds a quote offline then keeps it visible", async ({ page, context }) => {
    await signIn(page);
    await addItem(page, "book", "Le Petit Prince");
    await page.getByRole("link", { name: "Le Petit Prince" }).click();

    await context.setOffline(true);
    await page.getByTestId("detail-add-quote").click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel(t("detail.quotes.text")).fill("On ne voit bien qu'avec le cœur.");
    await sheet.getByRole("button", { name: t("action.add"), exact: true }).click();
    await expect(sheet).toBeHidden();

    await expect(page.getByTestId("detail-quotes")).toContainText(
      "On ne voit bien qu'avec le cœur.",
    );
    await context.setOffline(false);
  });
});
