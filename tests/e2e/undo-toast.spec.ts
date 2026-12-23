import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { seedBareBook } from "./direct-edit-helpers";
import { quickAdd, signIn } from "./list-helpers";
import { row, seedItems, swipeRow } from "./list-row-helpers";

/** 028 FR-021 — the undo toast waits for the owner, stays reachable and follows them. */
const PHONE = { width: 390, height: 844 };
const KEYBOARD = 336;
test.use({ viewport: PHONE });

const t = (key: keyof typeof fr): string => fr[key];
const toast = (page: Page) => page.getByTestId("undo-toast");

async function openShopping(page: Page, title: string): Promise<void> {
  await signIn(page);
  await seedItems(page, [{ type: "shopping", title }]);
  await page.goto("/lists/shopping");
  await expect(row(page, title)).toBeVisible();
}

test("the toast waits under the pointer, the focus and a sheet, then leaves", async ({ page }) => {
  await openShopping(page, "Pain");
  await page.clock.install();
  await swipeRow(row(page, "Pain"), "left");
  await expect(toast(page)).toBeVisible();

  await toast(page).hover();
  await page.clock.fastForward(20_000);
  await expect(toast(page)).toBeVisible();

  await page.getByTestId("undo-toast-action").focus();
  await page.mouse.move(5, 5);
  await page.clock.fastForward(20_000);
  await expect(toast(page)).toBeVisible();

  await page.locator("[data-testid=nav-quick-add]:visible").click();
  await expect(quickAdd.sheet(page)).toBeVisible();
  await page.clock.fastForward(20_000);
  await expect(toast(page)).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(quickAdd.sheet(page)).toBeHidden();
  await expect(toast(page)).toBeVisible();

  await page.clock.fastForward(5_000);
  await expect(toast(page)).toHaveCount(0);
});

test("a mouse at rest where the toast comes up does not hold it", async ({ page }) => {
  await signIn(page);
  const deleteFromTheKeyboard = async (title: string) => {
    const { id } = await seedBareBook(page, title);
    await page.goto(`/items/${id}`);
    await page.getByTestId("detail-delete").focus();
    await page.keyboard.press("Enter");
    await expect(toast(page)).toBeVisible();
  };
  await deleteFromTheKeyboard("Vol de nuit");
  const { x, y, width, height } = (await toast(page).boundingBox())!;
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 });

  await page.mouse.move(x + width / 4, y + height / 2);
  await deleteFromTheKeyboard("Terre des hommes");
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 });
});

test("the toast sits above the keyboard and leaves the text its focus", async ({ page }) => {
  await openShopping(page, "Pain");
  await swipeRow(row(page, "Pain"), "left");
  const bottom = () => toast(page).evaluate((element) => element.getBoundingClientRect().bottom);
  // Over the bottom bar, as before.
  await expect.poll(bottom).toBeLessThanOrEqual(PHONE.height - 64);

  await page.evaluate((inset) => {
    document.documentElement.style.setProperty("--keyboard-inset", `${inset}px`);
    const field = document.createElement("textarea");
    field.id = "typing";
    document.querySelector("main")!.prepend(field);
    field.focus();
  }, KEYBOARD);
  await expect.poll(bottom).toBeCloseTo(PHONE.height - KEYBOARD - 16, 0);

  await page.getByTestId("undo-toast-action").click();
  await expect(row(page, "Pain")).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  await expect(page.locator("#typing")).toBeFocused();
});

test("a change left by the previous page is offered once", async ({ page }) => {
  await openShopping(page, "Pain");
  await page.evaluate(() => {
    sessionStorage.setItem(
      "muni.undo.next-page",
      JSON.stringify({
        at: Date.now(),
        message: "Titre modifié",
        undo: [{ kind: "restore", owner: { kind: "item", id: "none" } }],
      }),
    );
  });
  await page.goto("/lists/books");
  await expect(toast(page)).toContainText("Titre modifié");
  await expect(toast(page).getByRole("button", { name: t("action.cancel") })).toBeVisible();

  // Followed again by a full load, then gone with its 5 s.
  await page.goto("/lists/shopping");
  await expect(toast(page)).toContainText("Titre modifié");
  await expect(toast(page)).toHaveCount(0, { timeout: 8_000 });
  await page.reload();
  await expect(row(page, "Pain")).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
});
