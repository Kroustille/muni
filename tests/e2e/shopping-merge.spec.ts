import { expect, test, type Locator, type Page } from "@playwright/test";

import { closeQuickAdd, openList, openQuickAddType, quickAdd, signIn, t } from "./list-helpers";
import { seedItems } from "./list-row-helpers";

/**
 * 025 US3: adding a product again adds up. Offline, quick add merges into the unchecked line with
 * the same name and unit, brings a checked one back from the Panier, keeps other units and longer
 * names apart, says so on the row before the add, and tells it after with « Annuler ».
 */

test.use({ viewport: { width: 390, height: 844 } });

type Line = { title: string; hundredths: number | null; unit: string | null; checked: boolean };

/** The live shopping lines of the device store, by title. */
async function shoppingLines(page: Page): Promise<Line[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction("items").objectStore("items").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
    });
    db.close();
    return rows
      .filter((row) => row.type === "shopping" && row.deletedAt === null)
      .map((row) => ({
        title: row.title as string,
        hundredths: (row.quantityHundredths as number | null | undefined) ?? null,
        unit: (row.quantityUnit as string | null | undefined) ?? null,
        checked: row.checked === true,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  });
}

async function expectLines(page: Page, title: RegExp, lines: Omit<Line, "title">[]): Promise<void> {
  await expect
    .poll(async () =>
      (await shoppingLines(page))
        .filter((line) => title.test(line.title))
        .map(({ hundredths, unit, checked }) => ({ hundredths, unit, checked })),
    )
    .toEqual(lines);
}

const shoppingRow = (page: Page): Locator => quickAdd.manualRow(page, "shopping");
const undoLine = (page: Page): Locator =>
  quickAdd.sheet(page).getByTestId("quick-add-shopping-undo");
const announced = (page: Page, message: string): Locator =>
  quickAdd.sheet(page).getByRole("status").filter({ hasText: message });

const mergeHint = (before: string, after: string): string =>
  t("shopping.add.hint.merge").replace("{before}", before).replace("{after}", after);
const merged = (title: string, total: string): string =>
  t("shopping.add.merged").replace("{title}", title).replace("{total}", total);
const revived = (title: string): string => t("shopping.add.revived").replace("{title}", title);

async function addWithReturn(page: Page, text: string): Promise<void> {
  await quickAdd.input(page).fill(text);
  await quickAdd.input(page).press("Enter");
  await expect(quickAdd.input(page)).toHaveValue("");
  await expect(quickAdd.input(page)).toBeFocused();
}

test("offline: merge, other unit, longer name, revive, the hints and « Annuler » (025 US3)", async ({
  page,
  context,
}) => {
  await signIn(page);
  await seedItems(page, [
    {
      type: "shopping",
      title: "Lait",
      quantity: "2\u00a0L",
      quantityHundredths: 200,
      quantityUnit: "l",
      quantityNote: null,
    },
    { type: "shopping", title: "Farine", quantity: "500 g" },
    {
      type: "shopping",
      title: "Beurre",
      checked: true,
      quantity: "250\u00a0g",
      quantityHundredths: 25_000,
      quantityUnit: "g",
      quantityNote: null,
    },
  ]);
  await openList(page, "shopping");
  await openQuickAddType(page, "shopping");
  await context.setOffline(true);

  // « lait 1 L » onto « Lait · 2 L »: the row says it first, then one line at 3 L.
  await quickAdd.input(page).fill("lait 1 L");
  await expect(shoppingRow(page)).toContainText(mergeHint("2\u00a0L", "3\u00a0L"));
  await quickAdd.input(page).press("Enter");
  await expect(undoLine(page)).toContainText(merged("Lait", "3\u00a0L"));
  await expect(announced(page, merged("Lait", "3\u00a0L"))).toHaveCount(1);
  await expectLines(page, /^lait$/iu, [{ hundredths: 300, unit: "l", checked: false }]);
  await undoLine(page)
    .getByRole("button", { name: t("action.cancel"), exact: true })
    .click();
  await expect(undoLine(page)).toHaveCount(0);
  await expectLines(page, /^lait$/iu, [{ hundredths: 200, unit: "l", checked: false }]);

  // « lait d'avoine » only starts the same: a second line, no hint.
  await quickAdd.input(page).fill("lait d'avoine");
  await expect(shoppingRow(page)).toContainText(t("quickAdd.manual.shopping"));
  await addWithReturn(page, "lait d'avoine");
  await expectLines(page, /^lait/iu, [
    { hundredths: 200, unit: "l", checked: false },
    { hundredths: null, unit: null, checked: false },
  ]);

  // « farine 1 kg » while « Farine · 500 g » is there: another unit, two lines, nothing converted.
  await quickAdd.input(page).fill("farine 1 kg");
  await expect(shoppingRow(page)).not.toContainText(mergeHint("500\u00a0g", "1\u00a0kg"));
  await addWithReturn(page, "farine 1 kg");
  await expectLines(page, /^farine$/iu, [
    { hundredths: 100, unit: "kg", checked: false },
    { hundredths: null, unit: null, checked: false },
  ]);

  // « beurre » with « Beurre » in the Panier: it comes back with the new quantity.
  await quickAdd.input(page).fill("beurre");
  await expect(shoppingRow(page)).toContainText(t("shopping.add.hint.revive"));
  await quickAdd.input(page).press("Enter");
  await expect(undoLine(page)).toContainText(revived("Beurre"));
  await expect(announced(page, revived("Beurre"))).toHaveCount(1);
  await expectLines(page, /^beurre$/iu, [{ hundredths: null, unit: null, checked: false }]);
  await undoLine(page)
    .getByRole("button", { name: t("action.cancel"), exact: true })
    .click();
  await expectLines(page, /^beurre$/iu, [{ hundredths: 25_000, unit: "g", checked: true }]);

  // « Kinder Bueno » twice makes « 2 ».
  await addWithReturn(page, "Kinder Bueno");
  await quickAdd.input(page).fill("Kinder Bueno");
  await expect(shoppingRow(page)).toContainText(mergeHint("1", "2"));
  await quickAdd.input(page).press("Enter");
  await expect(undoLine(page)).toContainText(merged("Kinder Bueno", "2"));
  await expectLines(page, /^kinder bueno$/iu, [{ hundredths: 200, unit: "piece", checked: false }]);

  // Closing the sheet hands the undo still offered to the app's toast.
  await closeQuickAdd(page);
  const toast = page.getByRole("status").filter({ hasText: merged("Kinder Bueno", "2") });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: t("action.cancel"), exact: true }).click();
  await expectLines(page, /^kinder bueno$/iu, [{ hundredths: null, unit: null, checked: false }]);
  await context.setOffline(false);
});
