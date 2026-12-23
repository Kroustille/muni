import { expect, test } from "@playwright/test";

import {
  addItem,
  expectItemFields,
  openItem,
  openList,
  setItemFields,
  signIn,
  t,
} from "./list-helpers";

test.describe("movie pause and watched date", () => {
  test("pause film and set watched date on vu", async ({ page }) => {
    await signIn(page);
    const title = `Film Pause ${Date.now()}`;
    await addItem(page, "movie", title);
    await openList(page, "movies");
    await openItem(page, title);

    await setItemFields(page, { status: "paused" });
    await expect(page.getByTestId("detail-status-chip")).toContainText(t("status.paused"));
    await page.reload();
    await expectItemFields(page, { status: "paused" });

    // « Vu quand ? »: Aujourd'hui by default (the helper checks it), then « Une autre date ».
    await setItemFields(page, { status: "watched", finishedOn: "2026-03-15" });
    await expect(page.getByLabel(t("movies.watchedAt"), { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(t("movies.watchedAt"), { exact: true })).toHaveValue("2026-03-15");
    await expectItemFields(page, { finishedOn: "2026-03-15" });
  });
});
