import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  closeQuickAdd,
  locators,
  openList,
  openQuickAddType,
  quickAdd,
  quickAddAddButton,
  readLocalItem,
  signIn,
  t,
} from "./list-helpers";

/**
 * 025 US1: a product noted with its quantity in one go. Quick add reads « 2 kg pommes », shows
 * what it understood with − / + and the units (under « Courses »), and adds it in one tap or
 * Return, offline, with no network request.
 */

test.use({ viewport: { width: 390, height: 844 } });

const shoppingRow = (page: Page): Locator => quickAdd.manualRow(page, "shopping");
const control = (page: Page, part?: string): Locator =>
  quickAdd.sheet(page).getByTestId(part ? `quick-add-quantity-${part}` : "quick-add-quantity");
const unitChips = (page: Page): Locator =>
  control(page, "units").locator("[data-testid^=quick-add-quantity-unit-]");

async function unitOrder(page: Page): Promise<string[]> {
  return unitChips(page).evaluateAll((chips) =>
    chips.map((chip) => chip.getAttribute("data-testid")!.replace("quick-add-quantity-unit-", "")),
  );
}

/** Types `text`, checks the row's reading, then adds it with Return (field clears, keeps focus). */
async function addWithReturn(page: Page, text: string, reading: string): Promise<void> {
  await quickAdd.input(page).fill(text);
  await expect(shoppingRow(page)).toContainText(reading);
  await quickAdd.input(page).press("Enter");
  await expect(quickAdd.input(page)).toHaveValue("");
  await expect(quickAdd.input(page)).toBeFocused();
  await expect(quickAdd.shoppingAdded(page)).toContainText(reading);
}

async function expectLine(
  page: Page,
  title: string,
  hundredths: number | null,
  unit: string | null,
): Promise<void> {
  await expect
    .poll(async () => {
      const item = await readLocalItem(page, title);
      return (
        item && { hundredths: item.quantityHundredths ?? null, unit: item.quantityUnit ?? null }
      );
    })
    .toEqual({ hundredths, unit });
}

test.describe("shopping quantities in quick add (025 US1)", () => {
  test("offline under « Courses »: the reading, − / +, the units, and no request", async ({
    page,
    context,
  }) => {
    await signIn(page);
    await openList(page, "shopping");
    await openQuickAddType(page, "shopping");
    await expect(quickAdd.input(page)).toBeFocused();
    // The first sync ends first: a group still pulling would try again once offline.
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    const requests: string[] = [];
    // The list behind the sheet prefetches the new rows' pages (`?_rsc=`, Next's links); the
    // reading, the units and the adds themselves ask nothing of the network.
    page.on("request", (request) => {
      if (!new URL(request.url()).searchParams.has("_rsc")) requests.push(request.url());
    });

    // « 2 kg pommes »: the row reads it before anything is added, with kg and g put forward.
    await quickAdd.input(page).fill("2 kg pommes");
    await expect(shoppingRow(page)).toContainText("pommes · 2\u00a0kg");
    await expect(control(page, "value")).toHaveText("2\u00a0kg");
    expect((await unitOrder(page)).slice(0, 2)).toEqual(["kg", "g"]);
    await expect(control(page, "other")).toBeVisible();
    await quickAdd.input(page).press("Enter");
    await expect(quickAdd.input(page)).toHaveValue("");
    await expect(quickAdd.input(page)).toBeFocused();
    await expect(quickAdd.shoppingAdded(page)).toContainText("pommes · 2\u00a0kg");
    // The controls reset with the field.
    await expect(control(page)).toHaveCount(0);

    // « lait x2 »: a number alone, with L, cl and ml put forward; the « L » chip makes it 2 L.
    await quickAdd.input(page).fill("lait x2");
    await expect(shoppingRow(page)).toContainText("lait · 2");
    expect((await unitOrder(page)).slice(0, 3)).toEqual(["l", "cl", "ml"]);
    await control(page, "unit-l").click();
    await expect(shoppingRow(page)).toContainText("lait · 2\u00a0L");
    await expect(control(page, "unit-l")).toHaveAttribute("aria-pressed", "true");
    // The typed text is left alone and the field keeps focus for Return.
    await expect(quickAdd.input(page)).toHaveValue("lait x2");
    await expect(quickAdd.input(page)).toBeFocused();
    await quickAdd.input(page).press("Enter");
    await expect(quickAdd.shoppingAdded(page)).toContainText("lait · 2\u00a0L");

    // − / + move by the unit's step; « Autre unité » reveals the rest, the number stays.
    await quickAdd.input(page).fill("sucre 1 kg");
    await expect(shoppingRow(page)).toContainText("sucre · 1\u00a0kg");
    await control(page, "more").click();
    await expect(control(page, "value")).toHaveText("1,5\u00a0kg");
    await control(page, "less").click();
    await control(page, "less").click();
    await expect(control(page, "value")).toHaveText("0,5\u00a0kg");
    await expect(control(page, "less")).toBeDisabled();
    await expect(control(page, "unit-l")).toHaveCount(0);
    await control(page, "other").click();
    await control(page, "unit-l").click();
    await expect(shoppingRow(page)).toContainText("sucre · 0,5\u00a0L");
    await expect(control(page, "status")).toHaveText(
      t("shopping.quantity.announce").replace("{value}", "0,5\u00a0L"),
    );
    await expect(quickAdd.input(page)).toHaveValue("sucre 1 kg");
    await quickAddAddButton(shoppingRow(page)).click();
    await expect(quickAdd.input(page)).toHaveValue("");
    await expect(quickAdd.shoppingAdded(page)).toContainText("sucre · 0,5\u00a0L");

    // Eggs go box by box: 6 → 12 → 6.
    await quickAdd.input(page).fill("6 œufs");
    await expect(shoppingRow(page)).toContainText("œufs · 6");
    await control(page, "more").click();
    await expect(control(page, "value")).toHaveText("12");
    await control(page, "less").click();
    await expect(control(page, "value")).toHaveText("6");
    await quickAdd.input(page).press("Enter");
    await expect(quickAdd.shoppingAdded(page)).toContainText("œufs · 6");

    await addWithReturn(page, "500 g de farine", "farine · 500\u00a0g");
    // Numbers that are not quantities stay in the name.
    await quickAdd.input(page).fill("Pastis 51");
    await expect(control(page, "value")).toHaveText("1");
    await addWithReturn(page, "Pastis 51", "Pastis 51");
    await addWithReturn(page, "7up", "7up");
    await quickAdd.input(page).fill("1/2 melon");
    await expect(shoppingRow(page)).toContainText("1/2 melon");
    await expect(control(page, "value")).toHaveText("1");

    // « pommes 2kg » is the same product: the row says so, and the add sums.
    await quickAdd.input(page).fill("pommes 2kg");
    await expect(shoppingRow(page)).toContainText("pommes · 2\u00a0kg");
    await expect(shoppingRow(page)).toContainText(
      t("shopping.add.hint.merge").replace("{before}", "2\u00a0kg").replace("{after}", "4\u00a0kg"),
    );
    await quickAdd.input(page).press("Enter");
    await expect(quickAdd.input(page)).toHaveValue("");

    expect(requests).toEqual([]);
    await expectLine(page, "pommes", 400, "kg");
    await expectLine(page, "lait", 200, "l");
    await expectLine(page, "sucre", 50, "l");
    await expectLine(page, "œufs", 600, "piece");
    await expectLine(page, "farine", 50_000, "g");
    await expectLine(page, "Pastis 51", null, null);
    await expectLine(page, "7up", null, null);
    expect(await readLocalItem(page, "lait")).toMatchObject({ quantity: "2\u00a0L" });

    await closeQuickAdd(page);
    await context.setOffline(false);
  });

  test("under « Tout », the row shows what it understood and adds in one tap; three courses take 4 taps", async ({
    page,
  }) => {
    await signIn(page);
    let taps = 0;
    await locators.quickAddButton(page).click();
    taps += 1;
    await expect(quickAdd.chip(page, "all")).toHaveAttribute("aria-pressed", "true");

    for (const [text, reading] of [
      ["2 kg pommes", "pommes · 2\u00a0kg"],
      ["lait x2", "lait · 2"],
      ["pain", "pain"],
    ] as const) {
      await quickAdd.input(page).fill(text);
      await expect(shoppingRow(page)).toContainText(reading);
      // No − / + under « Tout »: a correction goes through « Courses » or the fiche.
      await expect(control(page)).toHaveCount(0);
      await quickAddAddButton(shoppingRow(page)).click();
      taps += 1;
      await expect(quickAdd.shoppingAdded(page)).toContainText(reading);
      await expect(quickAdd.input(page)).toHaveValue("");
      await expect(quickAdd.input(page)).toBeFocused();
    }
    expect(taps).toBeLessThanOrEqual(4);
    await expectLine(page, "pommes", 200, "kg");
    await expectLine(page, "lait", 200, "piece");
    await expectLine(page, "pain", null, null);
    await closeQuickAdd(page);
  });
});
