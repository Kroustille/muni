import { expect, test } from "@playwright/test";

import fr from "../../src/i18n/fr.json";
import {
  addItem,
  editItem,
  locators,
  saveItem,
  openItem,
  openList,
  selectors,
  signIn,
  t,
} from "./list-helpers";

test.describe("book pause and lending", () => {
  test("pause with pages read, lend, and return", async ({ page }) => {
    await signIn(page);
    const title = "Le Comte de Monte-Cristo";
    await addItem(page, "book", title);
    await openList(page, "books");
    await openItem(page, title, { edit: true });

    await page.getByLabel(t("field.status")).selectOption({ label: t("status.paused") });
    await page.getByLabel(t("books.pagesRead")).fill("120");
    await page.getByLabel(t("books.loan.to")).fill("Alex");
    await page.getByLabel(t("books.loan.since")).fill("2026-03-10");
    await saveItem(page);
    await expect(page.getByTestId("detail-status-chip")).toContainText(
      t("detail.status.withPage").replace("{status}", t("status.paused")).replace("{page}", "120"),
    );
    await expect(page.getByTestId("detail-information")).toContainText("Alex");

    await page.reload();
    await editItem(page);
    await expect(page.getByLabel(t("field.status"))).toHaveValue("paused");
    await expect(page.getByLabel(t("books.pagesRead"))).toHaveValue("120");
    await expect(page.getByLabel(t("books.loan.to"))).toHaveValue("Alex");

    await page.getByRole("button", { name: t("books.loan.return") }).click();
    await expect(page.getByRole("button", { name: t("books.loan.return") })).toHaveCount(0);
    await expect(page.getByLabel(t("books.loan.to"))).toHaveValue("");
    await page.reload();
    await expect(page.getByLabel(t("books.loan.to"))).toHaveValue("");

    await page.getByLabel(t("field.status")).selectOption({ label: selectors.statusReading });
    await saveItem(page);
    await page.reload();
    await expect(page.getByTestId("detail-status-chip")).toContainText(selectors.statusReading);
    await expect(page.getByRole("main")).not.toContainText("Alex");
  });
});
