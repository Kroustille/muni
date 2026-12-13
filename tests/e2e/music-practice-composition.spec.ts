import { expect, test } from "@playwright/test";

import {
  COMPOSITIONS,
  fill,
  menuAction,
  openComposition,
  quickAddComposition,
  signInToCompositions,
  t,
  undoToast,
} from "./composition-helpers";

test.describe("music practice compositions", () => {
  test("title-only quick add, the « ⋯ » menu, offline", async ({ page, context }) => {
    await signInToCompositions(page);
    await expect(page.getByTestId("music-practice-tabs")).toBeVisible();
    await expect(page.getByTestId("composition-quick-add-status")).toHaveCount(0);
    await quickAddComposition(page, "Pad dub mars");
    await expect(undoToast(page)).toContainText(
      fill("musicPractice.composition.added", { title: "Pad dub mars" }),
    );
    await expect(page.getByTestId("composition-group-idea")).toContainText("Pad dub mars");

    await openComposition(page, "Pad dub mars");
    await page.reload();
    await expect(page.getByTestId("composition-title")).toHaveText("Pad dub mars");

    await context.setOffline(true);
    try {
      await menuAction(page, "rename");
      await page.getByTestId("composition-rename-sheet-input").fill("Pad dub avril");
      await page.getByTestId("composition-rename-sheet-submit").click();
      await expect(page.getByTestId("composition-title")).toHaveText("Pad dub avril");
      await menuAction(page, "archive");
      await expect(page.getByTestId("composition-status")).toHaveText(
        t("musicPractice.status.composition.archived"),
      );
      await page.goto(COMPOSITIONS).catch(() => undefined);
    } finally {
      await context.setOffline(false);
    }
    await page.goto(COMPOSITIONS);
    await page.getByTestId("composition-tab-archived").click();
    await expect(page.getByTestId("composition-flat-archived")).toContainText("Pad dub avril");
  });

  test("delete from the menu, with « Annuler »", async ({ page }) => {
    await signInToCompositions(page);
    await quickAddComposition(page, "À effacer");
    await openComposition(page, "À effacer");
    await menuAction(page, "delete");
    await expect(page).toHaveURL(/\/music-practice\/compositions$/);
    await expect(undoToast(page)).toContainText(
      fill("musicPractice.composition.toast.deleted", { title: "À effacer" }),
    );
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(page.getByTestId("composition-group-idea")).toContainText("À effacer");
  });

  test("empty state copy SC-004", async ({ page }) => {
    await signInToCompositions(page);
    await expect(page.getByTestId("composition-empty")).toHaveText(
      t("musicPractice.empty.compositions"),
    );
  });
});
