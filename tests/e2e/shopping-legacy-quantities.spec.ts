import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { formatHlc } from "../../src/domain/clock";
import { itemToWire, newItem, type Item } from "../../src/domain/item";
import { shoppingQuantityPatch } from "../../src/domain/shopping/item-quantity";
import { openItem, readLocalItem, signIn } from "./list-helpers";
import { row } from "./list-row-helpers";

/**
 * 025 US5 (T2541): nothing is lost from before. Free-text quantities an older build pushed read
 * as a number and unit, a number and a précision, or a précision kept verbatim (scenario 1); an
 * older build's later text edit over a structured line wins as a whole after a pull (scenario 3).
 * Scenario 2, the older build itself, is covered by T2501–T2503 and T2522.
 */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

const NBSP = "\u00a0";
const SYNC_WITHIN_MS = 20_000;
const OLDER_DEVICE = "e2e00000-0000-4000-8000-000000000025";

/** A stamp from another device, `secondsAgo` before now. */
function stampFromOlderDevice(secondsAgo: number): string {
  return formatHlc({ wallMs: Date.now() - secondsAgo * 1_000, counter: 0, deviceId: OLDER_DEVICE });
}

async function push(page: Page, items: Item[]): Promise<void> {
  const response = await page.request.post("/api/sync/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { items: items.map((item) => itemToWire(item)) },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

/** A shopping line as a build before 025 writes it: the free text, stamped. */
function legacyLine(title: string, quantity: string, index: number): Item {
  const stamp = stampFromOlderDevice(120);
  const item = newItem({
    id: randomUUID(),
    type: "shopping",
    title,
    quantity,
    createdAt: new Date(Date.parse("2026-11-01T09:00:00.000Z") + index * 60_000).toISOString(),
  });
  return { ...item, fieldsUpdatedAt: { title: stamp, quantity: stamp, checked: stamp } };
}

const quantityOf = (page: Page, title: string) =>
  row(page, title).getByTestId("shopping-row-quantity");

async function openShoppingOnceSynced(page: Page, title: string): Promise<void> {
  await expect(async () => {
    await page.goto("/lists/shopping");
    await expect(row(page, title)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
}

test("US5-1: pre-025 texts read as number and unit, number and précision, or a précision", async ({
  page,
}) => {
  await signIn(page);
  await push(page, [
    legacyLine("Citrons", "2", 0),
    legacyLine("Pommes", "1kg", 1),
    legacyLine("Vin rouge", "75cl", 2),
    legacyLine("Pâtes", "2 paquets", 3),
    legacyLine("Persil", "un peu", 4),
  ]);
  await openShoppingOnceSynced(page, "Persil");

  await expect(quantityOf(page, "Citrons")).toHaveText("2");
  await expect(quantityOf(page, "Pommes")).toHaveText(`1${NBSP}kg`);
  await expect(row(page, "Pommes").getByRole("link")).toHaveAccessibleName(
    "Pommes, quantité : 1 kilogramme",
  );
  await expect(quantityOf(page, "Vin rouge")).toHaveText(`75${NBSP}cl`);
  await expect(quantityOf(page, "Pâtes")).toHaveText("2");
  await expect(row(page, "Pâtes")).toContainText("paquets");
  await expect(quantityOf(page, "Persil")).toHaveCount(0);
  await expect(row(page, "Persil")).toContainText("un peu");

  // The fiche reads them the same way; nothing is written until the owner changes something.
  await openItem(page, "Pâtes");
  await expect(page.getByTestId("detail-quantity-number")).toHaveValue("2");
  await expect(page.getByLabel("Précision", { exact: true })).toHaveValue("paquets");
  const stored = await readLocalItem(page, "Pâtes");
  expect(stored).toMatchObject({ quantity: "2 paquets", quantityHundredths: null });
});

test("US5-3: an older build's later text edit over a structured line wins as a whole", async ({
  page,
}) => {
  await signIn(page);
  const id = randomUUID();
  const createdAt = new Date(Date.now() - 3_600_000).toISOString();
  const written = stampFromOlderDevice(600);
  const structured: Item = {
    ...newItem({ id, type: "shopping", title: "Lait", createdAt }),
    ...shoppingQuantityPatch({ hundredths: 200, unit: "l", note: "bio" }),
    fieldsUpdatedAt: {
      title: written,
      checked: written,
      quantity: written,
      quantityHundredths: written,
      quantityUnit: written,
      quantityNote: written,
    },
  };
  await push(page, [structured]);
  await openShoppingOnceSynced(page, "Lait");
  await expect(quantityOf(page, "Lait")).toHaveText(`2${NBSP}L`);
  await expect(row(page, "Lait")).toContainText("bio");

  // The older build edits only its text field, later; it knows nothing of the other three.
  const olderEdit: Item = {
    ...newItem({ id, type: "shopping", title: "Lait", quantity: "3", createdAt }),
    fieldsUpdatedAt: { quantity: stampFromOlderDevice(5) },
  };
  await push(page, [olderEdit]);

  await expect(async () => {
    await page.reload();
    await expect(quantityOf(page, "Lait")).toHaveText("3", { timeout: 2_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  // A whole: the précision went with the older write, nothing half-old.
  await expect(row(page, "Lait")).not.toContainText("bio");
  await expect(row(page, "Lait").getByRole("link")).toHaveAccessibleName("Lait, quantité : 3");
  // The structured fields are still held, just older (no field lost).
  expect(await readLocalItem(page, "Lait")).toMatchObject({
    quantity: "3",
    quantityHundredths: 200,
    quantityUnit: "l",
    quantityNote: "bio",
  });
});
