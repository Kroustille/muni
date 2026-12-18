import { expect, test, type Browser, type Page } from "@playwright/test";

import { PHONE, openSecondDevice, signInReady } from "./code-projects-helpers";
import { closeQuickAdd, openItem, openQuickAddType, quickAdd, t } from "./list-helpers";
import { row } from "./list-row-helpers";
import { SYNC_WITHIN_MS } from "./project-ideas-page-helpers";

/**
 * 025 T2543: two devices, offline. Sync never merges lines by itself (decision 31): two adds of
 * « lait 1 L » make two lines, and the next add merges into the oldest. A merge on one device and
 * a unit change on the other converge on the later write, number, unit and précision together
 * (FR-030), so no mix of the two can come out.
 */

test.use(PHONE);

const NBSP = "\u00a0";

type Line = { hundredths: number | null; unit: string | null; note: string | null };
type StoredLine = Line & { createdAt: string };

/** The device's live lines of that title, oldest first. */
async function localLines(page: Page, title: string): Promise<StoredLine[]> {
  return page.evaluate(async (wanted) => {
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
      .filter((row) => row.type === "shopping" && row.deletedAt === null && row.title === wanted)
      .map((row) => ({
        hundredths: (row.quantityHundredths as number | null | undefined) ?? null,
        unit: (row.quantityUnit as string | null | undefined) ?? null,
        note: (row.quantityNote as string | null | undefined) ?? null,
        createdAt: row.createdAt as string,
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, title);
}

type ServerLine = {
  type: string;
  title: string;
  deleted_at: string | null;
  created_at: string;
  quantity_hundredths?: number | null;
  quantity_unit?: string | null;
  quantity_note?: string | null;
};

/** The server's live lines of that title, oldest first. */
async function serverLines(page: Page, title: string): Promise<StoredLine[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.ok()).toBe(true);
  const { items } = (await response.json()) as { items: ServerLine[] };
  return items
    .filter((item) => item.type === "shopping" && item.deleted_at === null && item.title === title)
    .map((item) => ({
      hundredths: item.quantity_hundredths ?? null,
      unit: item.quantity_unit ?? null,
      note: item.quantity_note ?? null,
      createdAt: item.created_at,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const withoutDates = (lines: StoredLine[]): Line[] =>
  lines.map(({ hundredths, unit, note }) => ({ hundredths, unit, note }));

/** Reloads both devices (each sync starts with the page) until server and devices agree. */
async function expectConverged(devices: Page[], title: string, expected: Line[]): Promise<void> {
  await expect(async () => {
    expect(withoutDates(await serverLines(devices[0]!, title))).toEqual(expected);
    for (const device of devices) {
      await device.reload();
      await expect
        .poll(async () => withoutDates(await localLines(device, title)), { timeout: 2_000 })
        .toEqual(expected);
    }
  }).toPass({ timeout: SYNC_WITHIN_MS });
}

async function addShopping(page: Page, text: string): Promise<void> {
  await quickAdd.input(page).fill(text);
  await quickAdd.input(page).press("Enter");
  await expect(quickAdd.input(page)).toHaveValue("");
}

const merged = (title: string, total: string): string =>
  t("shopping.add.merged").replace("{title}", title).replace("{total}", total);

/** Both devices signed in to the same account, on « Courses », with the pages cached. */
async function twoDevices(page: Page, browser: Browser) {
  await signInReady(page);
  await page.goto("/lists/shopping");
  const other = await openSecondDevice(browser, page);
  await other.goto("/lists/shopping");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  return other;
}

test("offline adds of « lait 1 L » on two devices make two lines; the next add merges into the oldest", async ({
  page,
  browser,
}) => {
  const other = await twoDevices(page, browser);

  await page.context().setOffline(true);
  await other.context().setOffline(true);
  await openQuickAddType(page, "shopping");
  await addShopping(page, "lait 1 L");
  await closeQuickAdd(page);
  await openQuickAddType(other, "shopping");
  await addShopping(other, "lait 1 L");
  await closeQuickAdd(other);

  await page.context().setOffline(false);
  await other.context().setOffline(false);

  // No write is dropped: two « lait · 1 L » lines on both devices.
  const one: Line = { hundredths: 100, unit: "l", note: null };
  await expectConverged([page, other], "lait", [one, one]);
  await expect(row(other, "lait")).toHaveCount(2);

  // On the device that added second, the next « lait 1 L » goes to the other device's line.
  const [oldest] = await localLines(other, "lait");
  await openQuickAddType(other, "shopping");
  await addShopping(other, "lait 1 L");
  await expect(quickAdd.sheet(other).getByTestId("quick-add-shopping-undo")).toContainText(
    merged("lait", `2${NBSP}L`),
  );
  await closeQuickAdd(other);
  const lines = await localLines(other, "lait");
  expect(lines[0]).toEqual({ ...oldest!, hundredths: 200 });
  expect(withoutDates(lines)).toEqual([{ hundredths: 200, unit: "l", note: null }, one]);

  await expectConverged([page, other], "lait", [{ hundredths: 200, unit: "l", note: null }, one]);
  await other.context().close();
});

test("a unit change on one device and a merge on the other: the later write wins, number, unit and précision together", async ({
  page,
  browser,
}) => {
  const other = await twoDevices(page, browser);
  await openQuickAddType(page, "shopping");
  await addShopping(page, "lait 2 L");
  await closeQuickAdd(page);
  await expectConverged([page, other], "lait", [{ hundredths: 200, unit: "l", note: null }]);

  // This device keeps the fiche open; the other one adds from quick add.
  await openItem(page, "lait");
  const fiche = page.getByTestId("detail-quantity");
  await expect(fiche).toBeVisible();
  const precision = page.getByLabel(t("shopping.precision.label"), { exact: true });

  // Round 1: the fiche writes first (cl, « entier »), the merge later. The merge wins whole:
  // 3 L and no précision, never « 3 cl » nor « 3 L · entier ».
  await page.context().setOffline(true);
  await other.context().setOffline(true);
  await page.getByTestId("detail-quantity-unit-cl").click();
  await precision.fill("entier");
  await precision.press("Tab");
  await expect
    .poll(async () => withoutDates(await localLines(page, "lait")))
    .toEqual([{ hundredths: 200, unit: "cl", note: "entier" }]);
  await openQuickAddType(other, "shopping");
  await addShopping(other, "lait 1 L");
  await expect(quickAdd.sheet(other).getByTestId("quick-add-shopping-undo")).toContainText(
    merged("lait", `3${NBSP}L`),
  );
  await closeQuickAdd(other);
  await page.context().setOffline(false);
  await other.context().setOffline(false);
  await expectConverged([page, other], "lait", [{ hundredths: 300, unit: "l", note: null }]);
  await expect(page.getByTestId("detail-quantity-number")).toHaveValue("3");
  await expect(page.getByTestId("detail-quantity-unit-l")).toHaveAttribute("aria-pressed", "true");
  await expect(precision).toHaveValue("");

  // Round 2: the merge first (4 L), the fiche later (cl, « bio »). The fiche wins whole:
  // 3 cl · bio, never « 4 cl » nor « 4 L · bio ».
  await other.goto("/lists/shopping");
  await page.context().setOffline(true);
  await other.context().setOffline(true);
  await openQuickAddType(other, "shopping");
  await addShopping(other, "lait 1 L");
  await expect(quickAdd.sheet(other).getByTestId("quick-add-shopping-undo")).toContainText(
    merged("lait", `4${NBSP}L`),
  );
  await closeQuickAdd(other);
  await page.getByTestId("detail-quantity-unit-cl").click();
  await precision.fill("bio");
  await precision.press("Tab");
  await expect
    .poll(async () => withoutDates(await localLines(page, "lait")))
    .toEqual([{ hundredths: 300, unit: "cl", note: "bio" }]);
  await page.context().setOffline(false);
  await other.context().setOffline(false);
  await expectConverged([page, other], "lait", [{ hundredths: 300, unit: "cl", note: "bio" }]);

  // Both devices show the same line: « 3 cl » with « bio » as its meta.
  await other.goto("/lists/shopping");
  await expect(row(other, "lait").getByTestId("shopping-row-quantity")).toHaveText(`3${NBSP}cl`);
  await expect(row(other, "lait")).toContainText("bio");
  await expect(page.getByTestId("detail-quantity-number")).toHaveValue("3");
  await expect(page.getByTestId("detail-quantity-unit-cl")).toHaveAttribute("aria-pressed", "true");
  await expect(precision).toHaveValue("bio");
  await other.context().close();
});
