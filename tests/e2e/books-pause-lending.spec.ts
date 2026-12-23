import { expect, test } from "@playwright/test";

import { openField } from "./direct-edit-helpers";
import {
  addItem,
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
    await expect(page.getByTestId("edit-settings")).toContainText("Alex");

    await page.reload();
    await expectItemFields(page, { status: "paused", page: 120, loan: { to: "Alex" } });

    // « Marquer comme rendu » is under the borrower's name, saved at once.
    const sheet = await openField(page, "loan");
    await expect(sheet).toContainText("Alex");
    await sheet.getByRole("button", { name: t("books.loan.return") }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.removed.loan"));
    await expectItemFields(page, { loan: { to: "" } });
    await page.reload();
    await expectItemFields(page, { loan: { to: "" } });

    await setItemFields(page, { status: "reading" });
    await page.reload();
    await expect(page.getByTestId("detail-status-chip")).toContainText(selectors.statusReading);
    await expect(page.getByRole("main")).not.toContainText("Alex");
  });
});
