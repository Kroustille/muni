import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { addItem, signIn } from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.describe("movie quotes", () => {
  test("adds a quote offline then keeps it visible", async ({ page, context }) => {
    await signIn(page);
    await addItem(page, "movie", "Le Fabuleux Destin");
    await page.getByRole("link", { name: "Le Fabuleux Destin" }).click();

    await context.setOffline(true);
    await page.getByTestId("detail-add-quote").click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel(t("detail.quotes.text")).fill("Sans amour, on ne vit pas, on survit.");
    await sheet.getByRole("button", { name: t("action.add"), exact: true }).click();
    await expect(sheet).toBeHidden();

    await expect(page.getByTestId("detail-quotes")).toContainText(
      "Sans amour, on ne vit pas, on survit.",
    );
    await context.setOffline(false);
  });
});
