import { expect, test, type Page } from "@playwright/test";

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
  expectReadingGoal,
  fieldBox,
  leaveField,
  openField,
  seedReadingGoal,
  storedReadingGoal,
  typeInField,
} from "./direct-edit-helpers";
import { seedItems } from "./list-row-helpers";
import { pushBooks, seedBook } from "./reading-days-seed";
import { parisDateKey } from "./today-helpers";

/**
 * 028 T2897: the reading goal of the year is changed where it is read, on `/books/insights`. It
 * lives on this device only.
 */

const YEAR = String(new Date().getFullYear());
const input = (page: Page) => page.getByTestId("edit-input");
const message = (page: Page) => page.getByTestId("edit-message");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const count = (page: Page) => page.getByTestId("reading-goal-count");
const invalid = t("books.insights.goal.invalid");
const alone = (books: number) =>
  t(books < 2 ? "books.insights.goal.alone_one" : "books.insights.goal.alone_other")
    .replace("{count}", String(books))
    .replace("{year}", YEAR);

const seedReadBook = (page: Page, title: string) =>
  seedItems(page, [
    { type: "book", title, status: "read", finishedOn: parisDateKey(), fieldsUpdatedAt: {} },
  ]);

async function openInsights(page: Page): Promise<void> {
  await page.goto("/books/insights");
  await expect(count(page)).toBeVisible();
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline: a first goal, then another number; what can't be one is said, and « Annuler » puts back", async ({
    page,
  }) => {
    await signInReady(page);
    await seedReadBook(page, "La Peste");
    await openInsights(page);
    await page.context().setOffline(true);

    // No made-up number: the books alone, and « + Objectif ».
    await expect(count(page)).toHaveText(alone(1));
    await expect(page.getByTestId("edit-add")).toHaveText([t("edit.label.objective")]);
    await openField(page, "target");
    await expect(input(page)).toHaveValue("");
    await leaveField(page, "escape");
    await expect(message(page)).toHaveCount(0);
    await typeInField(page, "target", "0");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveText(invalid);
    await expect(count(page)).toHaveText(alone(1));
    expect(await storedReadingGoal(page, YEAR)).toBeNull();

    await page.locator(add("target")).tap();
    await input(page).fill("12");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("books.insights.goal.added"));
    await expectReadingGoal(page, 1, "12 livres");
    await expect(page.getByTestId("edit-add")).toHaveCount(0);
    await undo(page).tap();
    await expect(count(page)).toHaveText(alone(1));
    expect(await storedReadingGoal(page, YEAR)).toBeNull();

    await typeInField(page, "target", "12");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("books.insights.goal.added"));
    for (const typed of ["0", "", "douze", "2,5"]) {
      await typeInField(page, "target", typed);
      await leaveField(page, "enter");
      await expect(message(page), typed).toHaveText(invalid);
      await expectReadingGoal(page, 1, "12 livres");
      expect(await storedReadingGoal(page, YEAR)).toBe(12);
    }

    // Reached by the change alone: no celebration, neither now nor once undone.
    await typeInField(page, "target", "1");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("books.insights.goal.saved"));
    await expectReadingGoal(page, 1, "1 livre");
    await page.context().setOffline(false);

    // « Annuler » follows to « Objectifs », which follows it, without a reload.
    await page.goto("/progression");
    const card = page.locator("[data-testid=goal-card][data-source=annual]");
    await expect(card).toContainText(`1 livre en ${YEAR}`);
    await undo(page).tap();
    await expect(card).toContainText(`12 livres en ${YEAR}`);
    expect(await storedReadingGoal(page, YEAR)).toBe(12);
    await expect(page.getByTestId("celebration-toast")).toHaveCount(0);
  });

  test("axe in light and dark, 44 px targets, and whole at 320 px and 200 % text", async ({
    page,
  }) => {
    await signInReady(page);
    await openInsights(page);
    const check = async (where: string) =>
      test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page, "[data-testid=reading-goal]");
        await expectApart(page, where);
      });
    await check("without a goal");
    await seedReadingGoal(page, 9_999);
    await openInsights(page);
    await check("read, with the hint");
    await openField(page, "target");
    await check("open");
    await leaveField(page, "escape");

    await setScreen(page, 320, 200);
    await expectWhole(page, "read");
    await typeInField(page, "target", "douze");
    await expectWhole(page, "open");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveText(invalid);
    await expectWhole(page, "the message");
    await expectApart(page, "the message");
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: added, changed and undone; a book pulled meanwhile leaves the typed number", async ({
    page,
  }) => {
    await signInReady(page);
    await openInsights(page);
    await tabTo(page, add("target"));
    await expect(page.locator(add("target"))).toHaveAccessibleName("Ajouter : objectif");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type("12");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("target"));
    await expect(page.locator(button("target"))).toHaveAccessibleName(
      "Modifier l'objectif : 12 livres",
    );
    await expect(toast(page)).toContainText(t("books.insights.goal.added"));

    await page.keyboard.press("Enter");
    await page.keyboard.type("20");
    // A book read elsewhere moves the count, not the number being typed.
    const today = parisDateKey();
    await pushBooks(page, [seedBook({ title: "Dune", status: "read", finishedOn: today })]);
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(count(page)).toHaveText("1\u00a0/", { timeout: 1_000 });
    }).toPass();
    await expect(input(page)).toHaveValue("20");
    await page.keyboard.press("Escape");
    await expect(toast(page)).toContainText(t("books.insights.goal.saved"));
    await expectReadingGoal(page, 1, "20 livres");
    await tabTo(page, "[data-testid=undo-toast-action]");
    await page.keyboard.press("Enter");
    await expectReadingGoal(page, 1, "12 livres");
    await openInsights(page);
    await expectVisibleFocus(page, { include: "main" });
  });
});
