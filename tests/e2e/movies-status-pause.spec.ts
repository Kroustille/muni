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

test.describe("movie pause and watched date", () => {
  test("pause film and set watched date on vu", async ({ page }) => {
    await signIn(page);
    const title = `Film Pause ${Date.now()}`;
    await addItem(page, "movie", title);
    await openList(page, "movies");
    await openItem(page, title, { edit: true });

    await page.getByLabel(t("field.status")).selectOption({ label: t("status.paused") });
    await saveItem(page);
    await expect(page.getByTestId("detail-status-chip")).toContainText(t("status.paused"));
    await page.reload();
    await editItem(page);
    await expect(page.getByLabel(t("field.status"))).toHaveValue("paused");

    await page.getByLabel(t("field.status")).selectOption({ label: t("status.watched") });
    // « Vu quand ? »: Aujourd'hui by default, « Une autre date » opens the day.
    await expect(page.getByTestId("finish-date-today")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("finish-date-other").click();
    await expect(page.getByLabel(t("movies.watchedAt"))).toBeVisible();
    await page.getByLabel(t("movies.watchedAt")).fill("2026-03-15");
    await saveItem(page);
    await page.reload();
    await editItem(page);
    await expect(page.getByLabel(t("movies.watchedAt"))).toHaveValue("2026-03-15");
  });
});
