import { expect, test, type Page } from "@playwright/test";

import type { Item } from "../../src/domain/item";
import { shoppingQuantityOf } from "../../src/domain/shopping/item-quantity";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldNames,
  leaveField,
  openField,
  seedBareShopping,
  seedFullShopping,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { locators } from "./list-helpers";
import { row } from "./list-row-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 028 T2873: a shopping line is changed where it is read, on its page and in the split panel. The
 * control of « Quantité » is the one of 025 (`shopping-quantity-fiche.spec.ts`).
 */

const box = (page: Page, field: string) => page.locator(`[data-field="${field}"][data-pattern]`);
const read = (page: Page, field: string) => box(page, field).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const unit = (page: Page, name: string) => page.getByTestId(`detail-quantity-unit-${name}`);
const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;
const quantity = async (page: Page, id: string) => shoppingQuantityOf(await stored(page, id));

const BIO = { hundredths: 200, unit: "kg", note: "bio" };

async function openLine(page: Page, line: Item): Promise<void> {
  await page.goto(`/items/${line.id}`);
  await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(line.title);
}

async function undoing(page: Page, message: string): Promise<void> {
  await expect(toast(page)).toContainText(message);
  await undo(page).tap();
  await expect(undo(page)).toHaveCount(0);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the name, offline: changed, undone, never empty; the list follows", async ({ page }) => {
    await signInReady(page);
    const line = await seedFullShopping(page);
    await openLine(page, line);
    await page.context().setOffline(true);

    // A quantity typed in the name stays in the name, as the form left it.
    await typeInField(page, "title", "Pommes 3 kg");
    await leaveField(page, "enter");
    await expect(read(page, "title")).toHaveText("Pommes 3 kg");
    // The typed words show before they are written.
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    expect(await stored(page, line.id)).toMatchObject({ title: "Pommes 3 kg" });
    expect(await quantity(page, line.id)).toEqual(BIO);
    await undoing(page, t("edit.saved.name"));
    await expect(read(page, "title")).toHaveText("Pommes");

    await typeInField(page, "title", " ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.nameBack"));
    await expect(read(page, "title")).toHaveText("Pommes");
    await expect(toast(page)).toHaveCount(0);
  });

  test("the précision, offline: from its « + », changed, taken away, undone each time", async ({
    page,
  }) => {
    await signInReady(page);
    const line = await seedBareShopping(page);
    await openLine(page, line);
    await page.context().setOffline(true);
    // Nothing always open but the quantity.
    await expect(page.getByLabel(t("shopping.precision.label"), { exact: true })).toHaveCount(0);
    expect(await fieldNames(page)).toEqual({
      fields: ["title", "quantity", "unit", "inBasket"],
      adds: ["quantityNote"],
    });

    await typeInField(page, "quantityNote", "à gratter");
    await leaveField(page, "tap");
    await expect(read(page, "quantityNote")).toHaveText("à gratter");
    await undoing(page, t("edit.added.quantityNote"));
    await expect(box(page, "quantityNote")).toHaveCount(0);
    await expect(page.locator(add("quantityNote"))).toBeVisible();
    expect((await quantity(page, line.id)).note).toBeNull();

    await typeInField(page, "quantityNote", "à gratter");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.added.quantityNote"));
    await typeInField(page, "quantityNote", "douces");
    await leaveField(page, "enter");
    await undoing(page, t("edit.saved.quantityNote"));
    await expect(read(page, "quantityNote")).toHaveText("à gratter");

    await typeInField(page, "quantityNote", "");
    await leaveField(page, "enter");
    await expect(box(page, "quantityNote")).toHaveCount(0);
    await undoing(page, t("edit.removed.quantityNote"));
    await expect(read(page, "quantityNote")).toHaveText("à gratter");
  });

  test("a précision left by tapping a unit, then +: nothing is lost, « Annuler » keeps them", async ({
    page,
  }) => {
    await signInReady(page);
    const line = await seedFullShopping(page);
    await openLine(page, line);
    await typeInField(page, "quantityNote", "les moins chères");
    await unit(page, "g").tap();
    await page.getByTestId("detail-quantity-more").tap();
    await expect
      .poll(() => quantity(page, line.id))
      .toEqual({ hundredths: 10_200, unit: "g", note: "les moins chères" });
    await undoing(page, t("edit.saved.quantityNote"));
    await expect
      .poll(() => quantity(page, line.id))
      .toEqual({ hundredths: 10_200, unit: "g", note: "bio" });
    const { fieldsUpdatedAt: stamps } = await stored(page, line.id);
    expect(stamps.quantityNote).toBe(stamps.quantityHundredths);
  });

  test("a line from before 025: its précision is read, changed and undone with its number", async ({
    page,
  }) => {
    await signInReady(page);
    const line = buildItem({ type: "shopping", title: "Farine", quantity: "500 g bio" });
    await seedLocal(page, { items: [line] });
    await openLine(page, line);
    await expect(page.getByTestId("detail-quantity-number")).toHaveValue("500");
    await expect(read(page, "quantityNote")).toHaveText("bio");
    await typeInField(page, "quantityNote", "T65");
    await leaveField(page, "enter");
    await expect(toast(page)).not.toContainText(t("edit.elsewhere"));
    await undoing(page, t("edit.saved.quantityNote"));
    await expect(read(page, "quantityNote")).toHaveText("bio");
    expect(await quantity(page, line.id)).toEqual({ hundredths: 50_000, unit: "g", note: "bio" });
  });

  test("« Dans le panier » without a toast; « Supprimer », then « Annuler »; an old `?edit=1`", async ({
    page,
  }) => {
    await signInReady(page);
    const line = await seedFullShopping(page);
    await page.goto(`/items/${line.id}?edit=1`);
    await expect(read(page, "title")).toHaveText(line.title);
    await expect(page).toHaveURL(new RegExp(`/items/${line.id}$`, "u"));
    await expect(page.getByTestId("detail-edit")).toHaveCount(0);

    const basket = page.getByTestId("detail-shopping-check");
    await basket.tap();
    await expect(basket).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await stored(page, line.id)).checked).toBe(true);
    await expect(toast(page)).toHaveCount(0);

    await page.getByTestId("detail-delete").tap();
    await expect(page).toHaveURL(/\/lists\/shopping$/u);
    await undoing(page, t("item.deleted"));
    await expect(row(page, line.title)).toBeVisible();
  });

  test("axe in light and dark, 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        await expectApart(page, where);
      });
    };
    await openLine(page, await seedBareShopping(page));
    await check("bare, with the hint and « + Précision »");
    await openField(page, "quantityNote");
    await check("précision open, empty");
    await openLine(page, await seedFullShopping(page));
    await check("full");
    await openField(page, "title");
    await check("name open");
    await typeInField(page, "quantityNote", "x".repeat(81));
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("shopping.precision.tooLong"));
    await check("précision too long");
  });

  for (const [width, percent] of [
    [320, 100],
    [320, 200],
  ] as const) {
    test(`nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
      page,
    }) => {
      await signInReady(page);
      const check = async (where: string) => {
        await expectWhole(page, where);
        await expectApart(page, where);
      };
      await openLine(page, await seedBareShopping(page));
      await setScreen(page, width, percent);
      await check("bare");
      const line = await seedFullShopping(page, {
        title: "Désodorisant hypoallergénique anticonstitutionnel pour l'appartement",
      });
      await openLine(page, line);
      await setScreen(page, width, percent);
      await check("full");
      await openField(page, "title");
      await check("name open");
      await typeInField(page, "quantityNote", "celui du magasin du coin, sans parfum ajouté");
      await check("précision open");
      await leaveField(page, "enter");
      await expect(toast(page)).toBeVisible();
      await expectWhole(page, "toast");
    });
  }
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const panel = (page: Page) => page.getByRole("complementary", { name: t("item.detailPanel") });

  test("in the split panel: the list follows, then « Ouvrir la fiche »", async ({ page }) => {
    await signInReady(page);
    const line = await seedFullShopping(page);
    await page.goto("/lists/shopping");
    await locators.itemLink(page, line.title).click();
    await expect(panel(page).getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
    await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText(line.title);

    await typeInField(page, "title", "Poires");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.name"));
    await expect(row(page, "Poires")).toBeVisible();
    await typeInField(page, "quantityNote", "mûres");
    await leaveField(page, "escape");
    await expect(row(page, "Poires")).toContainText("mûres");
    // Échap ends the typing, not the panel.
    await expect(read(page, "quantityNote")).toHaveText("mûres");
    await expectNoSeriousA11yViolations(page);
    await expectWhole(page, "panel", "main aside");

    await page.getByTestId("detail-open-page").click();
    await expect(page).toHaveURL(new RegExp(`/items/${line.id}$`, "u"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Poires");
  });

  test("with the keyboard alone: each text found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    const line = await seedFullShopping(page);
    await openLine(page, line);
    await expectVisibleFocus(page, { include: "main" });
    for (const [name, field, end] of [
      [t("edit.name.name"), "title", "Enter"],
      [t("edit.name.quantityNote"), "quantityNote", "Escape"],
    ] as const) {
      await tabTo(page, button(field));
      await expect(page.locator(button(field))).toHaveAccessibleName(
        t("edit.open").replace("{field}", name),
      );
      await page.keyboard.press("Enter");
      await expect(input(page)).toBeFocused();
      await page.keyboard.type(" vertes");
      await page.keyboard.press(end);
      await expectFocusOn(page, button(field));
      await expect(read(page, field)).toContainText("vertes");
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect(read(page, field)).not.toContainText("vertes");
      await expect(toast(page)).toHaveCount(0);
    }

    // Emptied: its « + » takes the focus.
    await tabTo(page, button("quantityNote"));
    await page.keyboard.press("Enter");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, add("quantityNote"));
  });
});
