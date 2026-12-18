import { expect, test, type Page } from "@playwright/test";

import { shoppingQuantityPatch } from "../../src/domain/shopping/item-quantity";
import type { ShoppingQuantity } from "../../src/domain/shopping/quantity";
import type { QuantityUnit } from "../../src/domain/units";
import { signIn, t } from "./list-helpers";
import { row, rows, seedItems, startListSelection, swipeRow } from "./list-row-helpers";

/**
 * 025 US2 (T2533): the shopping list reads like a ticket. The quantity sits at the right of each
 * line, aligned across rows and never cut, nothing at the default; « Œufs » 7 reads « 2 boîtes
 * de 6 »; the précision is the meta line; the Panier keeps the quantity in sourdine (SC-008).
 */

test.use({ viewport: { width: 390, height: 844 } });

const NBSP = "\u00a0";

/** A shopping line with its quantity written as 025 writes it (the four fields, D4). */
function line(
  title: string,
  hundredths = 100,
  unit: QuantityUnit = "piece",
  note: string | null = null,
  extra: Record<string, unknown> = {},
) {
  const quantity: ShoppingQuantity = { hundredths, unit, note };
  return { type: "shopping" as const, title, ...shoppingQuantityPatch(quantity), ...extra };
}

const quantityOf = (page: Page, title: string) =>
  row(page, title).getByTestId("shopping-row-quantity");

async function openShopping(page: Page): Promise<void> {
  await page.goto("/lists/shopping");
  await expect(page.getByRole("heading", { level: 1, name: t("list.shopping") })).toBeVisible();
}

/** A name of exactly `length` characters, words included, so it wraps like a real one. */
function longName(start: string, length = 60): string {
  const words = `${start} de la ferme du coin bien frais au lait cru affiné longtemps`;
  return words.padEnd(length, " x").slice(0, length).trimEnd();
}

test("SC-008: thirty lines with long names keep every quantity whole and in one right-aligned column", async ({
  page,
}) => {
  await signIn(page);
  const units: [number, QuantityUnit][] = [
    [100, "piece"],
    [300, "piece"],
    [100, "l"],
    [150, "l"],
    [50000, "g"],
    [150000, "g"],
    [200, "kg"],
    [7500, "cl"],
    [999900, "ml"],
    [700, "piece"],
  ];
  const lines = Array.from({ length: 30 }, (_, index) => {
    const [hundredths, unit] = units[index % units.length]!;
    const title = index % 3 === 0 ? longName(`Produit ${index + 1}`) : `Produit ${index + 1}`;
    return line(title, hundredths, unit, index % 4 === 0 ? "bio" : null);
  });
  await seedItems(page, lines);
  await openShopping(page);
  await expect(rows(page)).toHaveCount(30);

  // Nothing at the default: 3 lines in 10 are « 1 » alone.
  await expect(page.getByTestId("shopping-row-quantity")).toHaveCount(27);

  const boxes = await rows(page).evaluateAll((elements) =>
    elements.map((element) => {
      const rowBox = element.getBoundingClientRect();
      const quantity = element.querySelector<HTMLElement>("[data-testid=shopping-row-quantity]");
      if (quantity === null) return null;
      const box = quantity.getBoundingClientRect();
      return {
        rowLeft: rowBox.left,
        rowRight: rowBox.right,
        rowTop: rowBox.top,
        rowBottom: rowBox.bottom,
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        cut: quantity.scrollWidth > quantity.clientWidth + 0.5,
      };
    }),
  );
  const shown = boxes.filter((box) => box !== null);
  expect(shown).toHaveLength(27);
  const rightEdge = shown[0]!.right;
  for (const box of shown) {
    expect(box.cut).toBe(false);
    expect(box.left).toBeGreaterThanOrEqual(box.rowLeft);
    expect(box.right).toBeLessThanOrEqual(box.rowRight);
    expect(box.top).toBeGreaterThanOrEqual(box.rowTop);
    expect(box.bottom).toBeLessThanOrEqual(box.rowBottom);
    expect(Math.abs(box.right - rightEdge)).toBeLessThan(0.5);
  }
  // The largest number shows whole, grouped by thousands.
  await expect(quantityOf(page, "Produit 9")).toHaveText(/^9\s999\u00a0ml$/u);
});

test("US2: a unit even at 1, a number alone from 2, eggs by the box, the précision as meta", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [
    line("Kinder Bueno"),
    line("Citrons", 300),
    line("Lait", 100, "l"),
    line("Œufs", 700),
    line("Pommes", 200, "kg", "bio"),
    line("Pain", 100, "piece", "complet"),
  ]);
  await openShopping(page);

  await expect(quantityOf(page, "Kinder Bueno")).toHaveCount(0);
  await expect(row(page, "Kinder Bueno").getByRole("link")).toHaveAccessibleName("Kinder Bueno");
  await expect(quantityOf(page, "Citrons")).toHaveText("3");
  await expect(quantityOf(page, "Lait")).toHaveText(`1${NBSP}L`);
  await expect(row(page, "Lait").getByRole("link")).toHaveAccessibleName(
    "Lait, quantité : 1 litre",
  );

  // US2-3: the lots to buy, the exact count in the accessible name.
  await expect(quantityOf(page, "Œufs")).toHaveText("2 boîtes de 6");
  await expect(row(page, "Œufs").getByRole("link")).toHaveAccessibleName(
    "Œufs, quantité : 7 œufs, 2 boîtes de 6",
  );

  // US2-4: the précision on the meta line, and in the name.
  await expect(row(page, "Pommes")).toContainText("bio");
  await expect(quantityOf(page, "Pommes")).toHaveText(`2${NBSP}kg`);
  await expect(row(page, "Pommes").getByRole("link")).toHaveAccessibleName(
    "Pommes, quantité : 2 kilogrammes, bio",
  );
  // At the default, the précision still shows, without a quantity.
  await expect(row(page, "Pain")).toContainText("complet");
  await expect(quantityOf(page, "Pain")).toHaveCount(0);
});

test("US2-5: the Panier keeps the quantity in sourdine; unchecking brings it back unchanged", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 150, "l"), line("Farine", 50000, "g", "T65")]);
  await openShopping(page);
  const toBuy = page.getByTestId("list-group-toBuy");
  const cart = page.getByTestId("list-group-cart");

  // The box follows the saved line (a controlled input): click, then wait for the write.
  await page.getByRole("checkbox", { name: "Lait" }).click();
  await expect(page.getByRole("checkbox", { name: "Lait" })).toBeChecked();
  await expect(cart.getByTestId("shopping-row-quantity")).toHaveText(`1,5${NBSP}L`);
  await expect(cart.getByTestId("shopping-row-quantity")).toHaveClass(/text-sourdine/);

  await page.getByRole("checkbox", { name: "Lait" }).click();
  await expect(cart).toHaveCount(0);
  await expect(toBuy.filter({ has: row(page, "Lait") })).toHaveCount(1);
  await expect(quantityOf(page, "Lait")).toHaveText(`1,5${NBSP}L`);
  await expect(quantityOf(page, "Lait")).not.toHaveClass(/text-sourdine/);

  // A swipe right still checks the line, quantity and précision kept.
  await swipeRow(row(page, "Farine"), "right");
  await expect(page.getByRole("checkbox", { name: "Farine" })).toBeChecked();
  await expect(cart.getByTestId("shopping-row-quantity")).toHaveText(`500${NBSP}g`);
  await expect(row(page, "Farine")).toContainText("T65");
});

test("US2: selection mode keeps the quantities at the right", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l"), line("Œufs", 700), line("Kinder Bueno")]);
  await openShopping(page);
  await startListSelection(page);

  const selection = rows(page);
  await expect(selection).toHaveCount(3);
  await expect(
    selection.filter({ hasText: "Lait" }).getByTestId("shopping-row-quantity"),
  ).toHaveText(`2${NBSP}L`);
  await expect(
    selection.filter({ hasText: "Œufs" }).getByTestId("shopping-row-quantity"),
  ).toHaveText("2 boîtes de 6");
  await expect(
    selection.filter({ hasText: "Kinder Bueno" }).getByTestId("shopping-row-quantity"),
  ).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Lait" }).check();
  await expect(page.getByRole("checkbox", { name: "Lait" })).toBeChecked();
});
