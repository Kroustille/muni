import { expect, test } from "@playwright/test";

import {
  addItem,
  editItem,
  expectItemFields,
  openItem,
  openList,
  selectors,
  setItemFields,
  signIn,
  t,
} from "./list-helpers";

test.describe("book pause and lending", () => {
  test("pause with pages read, lend, and return", async ({ page }) => {
    await signIn(page);
    const title = "Le Comte de Monte-Cristo";
    await addItem(page, "book", title);
    await openList(page, "books");
    await openItem(page, title);

    await setItemFields(page, {
      status: "paused",
      page: 120,
      loan: { to: "Alex", since: "2026-03-10" },
    });
    await expect(page.getByTestId("detail-status-chip")).toContainText(
      t("detail.status.withPage").replace("{status}", t("status.paused")).replace("{page}", "120"),
    );
    await expect(page.getByTestId("detail-information")).toContainText("Alex");

    await page.reload();
    await expectItemFields(page, { status: "paused", page: 120, loan: { to: "Alex" } });

    // « Marquer comme rendu » is a button of the form, saved at once (028 T2861 moves it).
    await editItem(page);
    await page.getByRole("button", { name: t("books.loan.return") }).click();
    await expect(page.getByRole("button", { name: t("books.loan.return") })).toHaveCount(0);
    await expectItemFields(page, { loan: { to: "" } });
    await page.reload();
    await expectItemFields(page, { loan: { to: "" } });

    await setItemFields(page, { status: "reading" });
    await page.reload();
    await expect(page.getByTestId("detail-status-chip")).toContainText(selectors.statusReading);
    await expect(page.getByRole("main")).not.toContainText("Alex");
  });
});
