import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { PHONE, signInReady } from "./code-projects-helpers";
import { fieldBox, leaveField, openField, seedFullBook } from "./direct-edit-helpers";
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

test.describe("a citation open on its page", () => {
  test.use(PHONE);

  test("shows « p. » beside the number, and its words don't move", async ({ page }) => {
    await signInReady(page);
    const { book, quote } = await seedFullBook(page);
    await page.goto(`/items/${book.id}`);
    const box = fieldBox(page, `quote:${quote.id}`);
    const words = box.getByTestId("edit-read");
    await expect(words).toBeVisible();
    await words.scrollIntoViewIfNeeded();
    /** From the top of the citation: the page itself may scroll above the keyboard. */
    const place = async () => {
      const [outer, inner] = [(await box.boundingBox())!, (await words.boundingBox())!];
      return [inner.x - outer.x, inner.y - outer.y, inner.width, inner.height].map(Math.round);
    };
    const before = await place();

    await openField(page, `quote:${quote.id}`);
    expect(await place()).toEqual(before);
    const number = box.getByTestId("edit-input").nth(1);
    await expect(number).toHaveValue("112");
    await expect(number).toHaveAccessibleName(t("books.quotes.page"));
    const mark = box.getByText(t("detail.quotes.pageMark"), { exact: true });
    const [left, right] = [(await mark.boundingBox())!, (await number.boundingBox())!];
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(left.y).toBeGreaterThanOrEqual(right.y);
    expect(left.y + left.height).toBeLessThanOrEqual(right.y + right.height);

    // A finger on « p. » keeps the citation open, and the page number as it was.
    await mark.tap();
    await expect(number).toHaveValue("112");
    await leaveField(page, "escape");
    await expect(box).toContainText("p. 112");
  });
});
