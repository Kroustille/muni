import { expect, test, type Page } from "@playwright/test";

import type { Item } from "../../src/domain/item";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  leaveField,
  seedBareBook,
  seedFullBook,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 028 stage 2 (T2856): a book, a film or a series is changed where it is read, on its page and in
 * the split panel. No « Modifier », no « Enregistrer »; each « Annuler » gives the exact value back.
 */

const box = (page: Page, field: string) => page.locator(`[data-field="${field}"][data-pattern]`);
const read = (page: Page, field: string) => box(page, field).getByTestId("edit-read");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;

async function openWork(page: Page, item: Item): Promise<void> {
  await page.goto(`/items/${item.id}`);
  await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.title);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("a book, then a film: the title changed where it is read, and undone", async ({ page }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    const film = buildItem({ type: "movie", title: "Perfect Days", mediaKind: "film" });
    await seedLocal(page, { items: [film] });
    for (const work of [book, film]) {
      await openWork(page, work);
      await expect(page.getByTestId("detail-edit")).toHaveCount(0);
      await typeInField(page, "title", "Un autre titre");
      await leaveField(page, "enter");
      await expect(toast(page)).toContainText(t("edit.saved.title"));
      expect((await stored(page, work.id)).title).toBe("Un autre titre");
      await undo(page).tap();
      await expect(read(page, "title")).toHaveText(work.title);
      expect((await stored(page, work.id)).title).toBe(work.title);
    }
  });
});
