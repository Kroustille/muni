import { expect, test, type Locator, type Page } from "@playwright/test";

import { shoppingQuantityPatch } from "../../src/domain/shopping/item-quantity";
import type { QuantityUnit } from "../../src/domain/units";
import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import {
  closeQuickAdd,
  editItem,
  openItem,
  openQuickAddType,
  quickAdd,
  signIn,
  t,
} from "./list-helpers";
import { row, rows, seedItems, startListSelection } from "./list-row-helpers";

/**
 * 025 T2545: quantities for every reader. axe (WCAG 2.1 AA, light and dark) on the list with
 * quantities, a précision, eggs, the Panier and selection; the fiche's read view and form; quick
 * add's « Courses » row with « Autre unité » open. The names and announcements a screen reader
 * gets, 44 px targets, a visible focus, and a 320 px screen at 200 % text.
 */

test.use({ viewport: { width: 390, height: 844 } });

const NBSP = "\u00a0";

function line(
  title: string,
  hundredths = 100,
  unit: QuantityUnit = "piece",
  note: string | null = null,
  extra: Record<string, unknown> = {},
) {
  return {
    type: "shopping" as const,
    title,
    ...shoppingQuantityPatch({ hundredths, unit, note }),
    ...extra,
  };
}

const LONG = "Fromage de chèvre frais de la ferme du coin, bien affiné";

const SEED = [
  line("Lait", 150, "l"),
  line("Pommes", 200, "kg", "bio"),
  line("Œufs", 700),
  line("Citrons", 300),
  line("Kinder Bueno"),
  line(LONG, 50000, "g", "le moins cher"),
  line("Farine", 100, "kg", "T65", { checked: true }),
];

/** fr.json with its `{name}` placeholders filled. */
const tf = (key: Parameters<typeof t>[0], values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    t(key),
  );

/** No horizontal scroll: the screen reflows (WCAG 1.4.10). */
async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

/** 320 px wide, 200 % text (the root font size, as a phone's large text does). */
async function largeTextAt320(page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
}

/** The element is inside the 320 px screen and, unless `clamped` (a title on two lines), whole. */
async function expectOnScreen(locator: Locator, what: string, clamped = false): Promise<void> {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  expect(box, what).not.toBeNull();
  expect(box!.x, what).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width, what).toBeLessThanOrEqual(320.5);
  if (clamped) return;
  const cut = await locator.evaluate((element) => element.scrollWidth > element.clientWidth + 0.5);
  expect(cut, `${what} cut`).toBe(false);
}

test("the shopping list: axe with quantities, précision, eggs, the Panier and selection; names; 320 px at 200 %", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, SEED);
  await page.goto("/lists/shopping");
  await expect(rows(page)).toHaveCount(SEED.length);

  // The link says the quantity in words, the précision after it; the box names the line.
  await expect(row(page, "Lait").getByRole("link")).toHaveAccessibleName(
    "Lait, quantité : 1,5 litre",
  );
  await expect(row(page, "Œufs").getByRole("link")).toHaveAccessibleName(
    "Œufs, quantité : 7 œufs, 2 boîtes de 6",
  );
  await expect(row(page, "Pommes").getByRole("link")).toHaveAccessibleName(
    "Pommes, quantité : 2 kilogrammes, bio",
  );
  await expect(row(page, "Kinder Bueno").getByRole("link")).toHaveAccessibleName("Kinder Bueno");
  await expect(page.getByRole("checkbox", { name: "Lait", exact: true })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Farine", exact: true })).toBeChecked();
  // The Panier's line keeps its quantity in its name.
  await expect(
    page.getByTestId("list-group-cart").getByRole("link", { name: /^Farine, / }),
  ).toHaveAccessibleName("Farine, quantité : 1 kilogramme, T65");

  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });

  // Selection mode: the same quantities, every box named.
  await startListSelection(page);
  await expect(page.getByRole("checkbox", { name: "Lait", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
  await page.getByRole("button", { name: t("list.selection.done") }).click();

  // 320 px at 200 %: the page reflows; the quantities leave the right edge for their own line
  // under the name, whole and on screen.
  await largeTextAt320(page);
  await expectNoHorizontalScroll(page);
  await expect(page.getByTestId("shopping-row-quantity").filter({ visible: true })).toHaveCount(0);
  const quantities = page.getByTestId("shopping-row-quantity-under");
  await expect(quantities.filter({ visible: true })).toHaveCount(6);
  for (let index = 0; index < 6; index += 1) {
    await expectOnScreen(quantities.nth(index), `quantity ${index + 1}`);
  }
  await expect(row(page, "Œufs").getByTestId("shopping-row-quantity-under")).toHaveText(
    "2 boîtes de 6",
  );
  // The link still says it all, once: the line under the name is hidden from screen readers.
  await expect(row(page, "Pommes").getByRole("link")).toHaveAccessibleName(
    "Pommes, quantité : 2 kilogrammes, bio",
  );
  await expect(row(page, "Pommes").getByTestId("shopping-row-quantity-under")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  // A long name wraps and clamps to two lines (016).
  await expectOnScreen(row(page, LONG).getByRole("link"), "long name", true);
  // Nothing squeezes the name to a letter per line: every name keeps a readable column and
  // « Pommes » holds on one line.
  const names = await rows(page).evaluateAll((elements) =>
    elements.map((element) => {
      const link = element.querySelector("a");
      const box = link?.getBoundingClientRect();
      const lineHeight = link ? parseFloat(getComputedStyle(link).lineHeight) : 0;
      return {
        title: link?.textContent ?? "",
        width: box?.width ?? 0,
        lines: box && lineHeight > 0 ? Math.round(box.height / lineHeight) : 0,
      };
    }),
  );
  for (const name of names) {
    expect(name.width, `« ${name.title} » width`).toBeGreaterThanOrEqual(80);
  }
  expect(names.find((name) => name.title === "Pommes")?.lines, "« Pommes » lines").toBe(1);
  await expectNoSeriousA11yViolations(page, { themes: ["light"] });
});

test("the fiche: axe on the read view and the form; the control's names, announcement and error; 320 px at 200 %", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, SEED);
  await page.goto("/lists/shopping");
  await openItem(page, "Lait");
  const control = page.getByTestId("detail-quantity");
  await expect(control).toBeVisible();

  // Names: the field is « Quantité », − and + say their step, the chips are « Unité ».
  await expect(page.getByTestId("detail-quantity-number")).toHaveAccessibleName(
    t("shopping.quantity.label"),
  );
  await expect(page.getByTestId("detail-quantity-less")).toHaveAccessibleName(
    `Retirer 0,5${NBSP}L`,
  );
  await expect(page.getByTestId("detail-quantity-more")).toHaveAccessibleName(
    `Ajouter 0,5${NBSP}L`,
  );
  await expect(control.getByRole("group", { name: t("shopping.unit.label") })).toBeVisible();
  await expect(page.getByTestId("detail-quantity-unit-l")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("textbox", { name: t("shopping.precision.label"), exact: true }),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "[data-testid=detail-quantity]" });
  await expectVisibleFocus(page, { include: "[data-testid=detail-quantity]" });

  // A step is announced politely; the new step is in the buttons' names.
  await page.getByTestId("detail-quantity-more").click();
  await expect(page.getByTestId("detail-quantity-status")).toHaveText(`Quantité : 2${NBSP}L`);
  await expect(page.getByTestId("detail-quantity-status")).toHaveAttribute("role", "status");

  // « Autre unité » from the keyboard: the rest appears and the focus lands on it.
  await page.getByTestId("detail-quantity-other").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("detail-quantity-other")).toHaveCount(0);
  const focusedChip = await page.evaluate(
    () => document.activeElement?.getAttribute("data-testid") ?? null,
  );
  expect(focusedChip).toMatch(/^detail-quantity-unit-/);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=detail-quantity]" });

  // A wrong number: the field is invalid and described by the calm message, read at once.
  await page.getByTestId("detail-quantity-number").fill("abc");
  await page.getByTestId("detail-quantity-number").press("Enter");
  const error = control.getByRole("alert");
  await expect(error).toHaveText(t("shopping.quantity.invalid"));
  await expect(page.getByTestId("detail-quantity-number")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("detail-quantity-number")).toHaveAccessibleDescription(
    t("shopping.quantity.invalid"),
  );
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=detail-quantity]" });
  await page.getByTestId("detail-quantity-number").fill("2");
  await page.getByTestId("detail-quantity-number").press("Enter");
  await expect(error).toHaveCount(0);

  // The edit form.
  await editItem(page);
  const form = page.getByTestId("shopping-form-quantity");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("shopping-form-quantity-number")).toHaveAccessibleName(
    t("shopping.quantity.label"),
  );
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "[data-testid=shopping-form-quantity]" });

  // 320 px at 200 %: − , the number and + stay on screen, the chips wrap.
  await page.goto(page.url().replace(/[?&]edit=1/, ""));
  await expect(control).toBeVisible();
  await largeTextAt320(page);
  await expectNoHorizontalScroll(page);
  for (const part of ["less", "number", "more", "unit-l", "other"]) {
    await expectOnScreen(page.getByTestId(`detail-quantity-${part}`), part);
  }
  await expectNoSeriousA11yViolations(page, {
    themes: ["light"],
    include: "[data-testid=detail-quantity]",
  });

  // Eggs: the lots line under the control.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/lists/shopping");
  await openItem(page, "Œufs");
  await expect(page.getByTestId("detail-quantity-more")).toHaveAccessibleName("Passer à 12");
  await expect(page.getByTestId("detail-quantity-lots")).toHaveText("2 boîtes de 6");
  await expectNoSeriousA11yViolations(page);
});

test("quick add under « Courses »: axe with « Autre unité » open; the row's names, hint and announcements; 320 px at 200 %", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, SEED);
  await page.goto("/lists/shopping");
  await openQuickAddType(page, "shopping");
  const sheet = quickAdd.sheet(page);
  const shoppingRow = quickAdd.manualRow(page, "shopping");

  // The reading and the merge hint are in the row; its button names what it adds.
  await quickAdd.input(page).fill("lait 1 L");
  await expect(shoppingRow).toContainText(`lait · 1${NBSP}L`);
  await expect(shoppingRow).toContainText(
    tf("shopping.add.hint.merge", { before: `1,5${NBSP}L`, after: `2,5${NBSP}L` }),
  );
  await expect(shoppingRow.getByRole("button", { name: /lait/ }).first()).toBeVisible();
  await expect(sheet.getByTestId("quick-add-quantity-less")).toHaveAccessibleName(
    `Retirer 0,5${NBSP}L`,
  );
  await expect(sheet.getByTestId("quick-add-quantity-more")).toHaveAccessibleName(
    `Ajouter 0,5${NBSP}L`,
  );
  await expect(sheet.getByRole("group", { name: t("shopping.unit.label") })).toBeVisible();

  // « Autre unité » open.
  await sheet.getByTestId("quick-add-quantity-other").click();
  await expect(sheet.getByTestId("quick-add-quantity-other")).toHaveCount(0);
  await expect(sheet.getByTestId("quick-add-quantity-unit-kg")).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=quick-add-sheet]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=quick-add-sheet]" });

  // + is announced, and the focus stays in the field so Return adds.
  await sheet.getByTestId("quick-add-quantity-more").click();
  await expect(sheet.getByTestId("quick-add-quantity-status")).toHaveText(`Quantité : 1,5${NBSP}L`);
  await expect(quickAdd.input(page)).toBeFocused();

  // The merge is announced in a status line, with « Annuler » named.
  await quickAdd.input(page).press("Enter");
  const merged = tf("shopping.add.merged", { title: "Lait", total: `3${NBSP}L` });
  await expect(sheet.getByRole("status").filter({ hasText: merged })).toHaveCount(1);
  await expect(
    sheet
      .getByTestId("quick-add-shopping-undo")
      .getByRole("button", { name: t("action.cancel"), exact: true }),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=quick-add-sheet]" });

  // 320 px at 200 %: the row and its control reflow inside the sheet.
  await largeTextAt320(page);
  await quickAdd.input(page).fill("2 kg pommes");
  await expect(shoppingRow).toContainText(`pommes · 2${NBSP}kg`);
  await expectNoHorizontalScroll(page);
  for (const part of ["less", "value", "more", "unit-kg"]) {
    await expectOnScreen(sheet.getByTestId(`quick-add-quantity-${part}`), part);
  }
  await expectNoSeriousA11yViolations(page, {
    themes: ["light"],
    include: "[data-testid=quick-add-sheet]",
  });
  await closeQuickAdd(page);
});
