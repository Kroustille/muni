import { expect, test, type Page } from "@playwright/test";

import { shoppingQuantityPatch } from "../../src/domain/shopping/item-quantity";
import type { QuantityUnit } from "../../src/domain/units";
import { editItem, openItem, readLocalItem, saveItem, signIn, t } from "./list-helpers";
import { row, seedItems } from "./list-row-helpers";

/**
 * 025 US4 (T2537): the fiche corrects a quantity. − / + step by the unit and save at once,
 * offline, in one tap (SC-009); the number field takes « 3 », « 1,5 » or « 1.5 », and a cleared
 * field is the default; a unit chip keeps the number; an invalid number or a précision over 80
 * characters is refused calmly and the stored value kept; the edit form saves the same group.
 */

test.use({ viewport: { width: 390, height: 844 } });

const NBSP = "\u00a0";

function line(
  title: string,
  hundredths = 100,
  unit: QuantityUnit = "piece",
  note: string | null = null,
) {
  return {
    type: "shopping" as const,
    title,
    ...shoppingQuantityPatch({ hundredths, unit, note }),
  };
}

const control = (page: Page) => page.getByTestId("detail-quantity");
const numberField = (page: Page) => page.getByTestId("detail-quantity-number");
const less = (page: Page) => page.getByTestId("detail-quantity-less");
const more = (page: Page) => page.getByTestId("detail-quantity-more");
const unitChip = (page: Page, unit: QuantityUnit) =>
  page.getByTestId(`detail-quantity-unit-${unit}`);
const precision = (page: Page) => page.getByLabel(t("shopping.precision.label"), { exact: true });

/** The local row's quantity group: the four fields and whether they share one stamp (D3). */
async function storedQuantity(page: Page, title: string) {
  const item = await readLocalItem(page, title);
  if (item === null) throw new Error(`No local item ${title}`);
  const stamps = item.fieldsUpdatedAt as Record<string, string | undefined>;
  const group = ["quantityHundredths", "quantityUnit", "quantityNote", "quantity"].map(
    (key) => stamps[key],
  );
  return {
    hundredths: item.quantityHundredths ?? null,
    unit: item.quantityUnit ?? null,
    note: item.quantityNote ?? null,
    text: item.quantity ?? null,
    oneStamp: group[0] !== undefined && group.every((stamp) => stamp === group[0]),
  };
}

async function typeNumber(page: Page, text: string, leave: "Enter" | "Tab" = "Enter") {
  await numberField(page).fill(text);
  await numberField(page).press(leave);
}

async function openShoppingItem(page: Page, title: string): Promise<void> {
  await page.goto("/lists/shopping");
  await expect(row(page, title)).toBeVisible();
  await openItem(page, title);
  await expect(control(page)).toBeVisible();
}

test("SC-009: + on « Lait · 2 L » makes 2,5 L in one tap, saved offline as one group", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l")]);
  await openShoppingItem(page, "Lait");
  await page.context().setOffline(true);

  // No quantity in the hero: it has its own control right below.
  await expect(page.getByTestId("detail-hero")).not.toContainText(`2${NBSP}L`);
  await expect(numberField(page)).toHaveValue("2");
  await expect(unitChip(page, "l")).toHaveAttribute("aria-pressed", "true");
  await expect(more(page)).toHaveAccessibleName(`Ajouter 0,5${NBSP}L`);

  await more(page).click();
  await expect(numberField(page)).toHaveValue("2,5");
  await expect(page.getByTestId("detail-quantity-status")).toHaveText(`Quantité : 2,5${NBSP}L`);
  await expect
    .poll(() => storedQuantity(page, "Lait"))
    .toEqual({ hundredths: 250, unit: "l", note: null, text: `2,5${NBSP}L`, oneStamp: true });

  await less(page).click();
  await expect(numberField(page)).toHaveValue("2");
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(200);
});

test("US4-2/3: typing « 1,5 », « 3 », « 1.5 »; − disabled at 0,5 L; a cleared field is the default", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l")]);
  await openShoppingItem(page, "Lait");
  await page.context().setOffline(true);

  await typeNumber(page, "1,5");
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(150);
  await typeNumber(page, "3", "Tab");
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(300);
  await typeNumber(page, "1.5");
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(150);
  await expect(numberField(page)).toHaveValue("1,5");

  await typeNumber(page, "0,5");
  await expect(less(page)).toBeDisabled();
  await expect(more(page)).toBeEnabled();
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(50);

  await typeNumber(page, "");
  await expect
    .poll(() => storedQuantity(page, "Lait"))
    .toEqual({ hundredths: null, unit: null, note: null, text: null, oneStamp: true });
  await expect(numberField(page)).toHaveValue("1");
  await expect(unitChip(page, "piece")).toHaveAttribute("aria-pressed", "true");
});

test("US4-5: « abc », 10 000 and three decimals show a calm message and keep the quantity", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l")]);
  await openShoppingItem(page, "Lait");

  for (const text of ["abc", "10 000", "1,555"]) {
    await typeNumber(page, text, "Tab");
    await expect(control(page).getByText(t("shopping.quantity.invalid"))).toBeVisible();
    await expect(numberField(page)).toHaveAttribute("aria-invalid", "true");
    expect((await storedQuantity(page, "Lait")).hundredths).toBe(200);
  }
  await typeNumber(page, "2,5");
  await expect(control(page).getByText(t("shopping.quantity.invalid"))).toHaveCount(0);
  await expect.poll(async () => (await storedQuantity(page, "Lait")).hundredths).toBe(250);
});

test("US4-4: a unit chip keeps the number; « Autre unité » reveals the rest", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l")]);
  await openShoppingItem(page, "Lait");

  await unitChip(page, "cl").click();
  await expect(unitChip(page, "cl")).toHaveAttribute("aria-pressed", "true");
  await expect(numberField(page)).toHaveValue("2");
  await expect
    .poll(() => storedQuantity(page, "Lait"))
    .toEqual({ hundredths: 200, unit: "cl", note: null, text: `2${NBSP}cl`, oneStamp: true });

  await expect(unitChip(page, "kg")).toHaveCount(0);
  await page.getByTestId("detail-quantity-other").click();
  await unitChip(page, "kg").click();
  await expect.poll(async () => (await storedQuantity(page, "Lait")).unit).toBe("kg");
  await expect(numberField(page)).toHaveValue("2");
});

test("US4-4: the unit picked in the fiche is remembered for that name", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [line("Lait", 200, "l"), { ...line("laits"), checked: true }]);
  await openShoppingItem(page, "Lait");
  await unitChip(page, "cl").click();
  await expect.poll(async () => (await storedQuantity(page, "Lait")).unit).toBe("cl");

  // The other line of the same name now puts « cl » first.
  await page.goto("/lists/shopping");
  const href = await row(page, "laits").getByRole("link").getAttribute("href");
  await page.goto(href!);
  const chips = page.getByTestId("detail-quantity-units").getByRole("button");
  await expect(chips.first()).toHaveText("cl");
  await expect(unitChip(page, "piece")).toHaveAttribute("aria-pressed", "true");
});

test("FR-027: « Œufs » 7 shows the exact count with « 2 boîtes de 6 » under it", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [line("Œufs", 700)]);
  await openShoppingItem(page, "Œufs");

  await expect(numberField(page)).toHaveValue("7");
  await expect(page.getByTestId("detail-quantity-lots")).toHaveText("2 boîtes de 6");
  await expect(more(page)).toHaveAccessibleName("Passer à 12");
  await more(page).click();
  await expect(numberField(page)).toHaveValue("12");
  await expect(page.getByTestId("detail-quantity-lots")).toHaveText("2 boîtes de 6");
  await less(page).click();
  await expect(numberField(page)).toHaveValue("6");
  await expect(less(page)).toBeDisabled();
  await expect(page.getByTestId("detail-quantity-lots")).toHaveText("1 boîte de 6");
});

test("US4: the précision saves on blur; over 80 characters is refused calmly", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [line("Pommes", 200, "kg")]);
  await openShoppingItem(page, "Pommes");
  await page.context().setOffline(true);

  await expect(precision(page)).toHaveAttribute("placeholder", t("shopping.precision.placeholder"));
  await precision(page).fill("  bio  ");
  await precision(page).press("Tab");
  await expect
    .poll(() => storedQuantity(page, "Pommes"))
    .toEqual({
      hundredths: 200,
      unit: "kg",
      note: "bio",
      text: `2${NBSP}kg · bio`,
      oneStamp: true,
    });

  await precision(page).fill("x".repeat(81));
  await precision(page).press("Enter");
  await expect(page.getByText(t("shopping.precision.tooLong"))).toBeVisible();
  expect((await storedQuantity(page, "Pommes")).note).toBe("bio");

  await precision(page).fill("");
  await precision(page).press("Tab");
  await expect(page.getByText(t("shopping.precision.tooLong"))).toHaveCount(0);
  await expect.poll(async () => (await storedQuantity(page, "Pommes")).note).toBe(null);
  // The number and unit are left as they were.
  expect(await storedQuantity(page, "Pommes")).toMatchObject({ hundredths: 200, unit: "kg" });
});

test("US4: the edit form saves number, unit and précision as one group", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [line("Farine", 50000, "g")]);
  await openShoppingItem(page, "Farine");
  await editItem(page);

  const form = page.getByTestId("shopping-form-quantity");
  await expect(form.getByTestId("shopping-form-quantity-number")).toHaveValue("500");
  await form.getByTestId("shopping-form-quantity-unit-kg").click();
  await form.getByTestId("shopping-form-quantity-number").fill("1,5");
  await page.getByLabel(t("shopping.precision.label"), { exact: true }).fill("T65");
  await saveItem(page);

  await expect
    .poll(() => storedQuantity(page, "Farine"))
    .toEqual({
      hundredths: 150,
      unit: "kg",
      note: "T65",
      text: `1,5${NBSP}kg · T65`,
      oneStamp: true,
    });
  await expect(numberField(page)).toHaveValue("1,5");
  await expect(unitChip(page, "kg")).toHaveAttribute("aria-pressed", "true");
  await expect(precision(page)).toHaveValue("T65");
});
