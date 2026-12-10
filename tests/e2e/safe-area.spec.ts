import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addItem,
  closeQuickAdd,
  openItem,
  quickAdd,
  quickAddAddButton,
  requestMagicLink,
  signIn,
  t,
  uniqueEmail,
} from "./list-helpers";

/**
 * Installed PWA on an iPhone (standalone, viewport-fit=cover): the page runs under the status
 * bar and iOS lays the keyboard over it. Chromium has neither, so these tests override the CSS
 * variables every screen reads (globals.css) with an iPhone 390×844's values: a 59 px status bar,
 * and a 336 px keyboard leaving a 508 px visual viewport.
 */
const PHONE = { width: 390, height: 844 };
const STATUS_BAR = 59;
const KEYBOARD = 336;

/** Overrides the inset variables on every document of the page (before the app's own CSS wins). */
async function simulateInsets(page: Page, variables: Record<string, string>): Promise<void> {
  const css = `:root{${Object.entries(variables)
    .map(([name, value]) => `${name}:${value} !important`)
    .join(";")}}`;
  await page.addInitScript((text) => {
    const add = () => {
      const style = document.createElement("style");
      style.dataset.test = "safe-area";
      style.textContent = text;
      document.head.appendChild(style);
    };
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add, { once: true });
  }, css);
}

async function top(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, "element has a layout box").not.toBeNull();
  return box!.y;
}

async function bottom(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, "element has a layout box").not.toBeNull();
  return box!.y + box!.height;
}

const heading = (page: Page) => page.getByRole("heading", { level: 1 }).first();

test("every screen starts below the status bar and sticky headers pin right under it", async ({
  page,
}) => {
  await simulateInsets(page, { "--safe-top": `${STATUS_BAR}px` });

  // Sign-in and the magic-link landing, on a short screen where the content cannot be centred.
  await page.setViewportSize({ width: PHONE.width, height: 320 });
  const email = uniqueEmail();
  const link = await requestMagicLink(page, email);
  await page.goto("/sign-in");
  expect(await top(heading(page))).toBeGreaterThanOrEqual(STATUS_BAR);
  await page.goto(link);
  await expect(heading(page)).toHaveText(t("signIn.title"));
  expect(await top(heading(page))).toBeGreaterThanOrEqual(STATUS_BAR);

  await page.setViewportSize(PHONE);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== "/auth/verify", { waitUntil: "load" }),
    page.getByRole("button", { name: t("verify.confirm") }).click(),
  ]);
  await expect(page).toHaveURL("/");

  for (const path of ["/", "/library", "/lists/books", "/pratiques", "/settings", "/souvenirs"]) {
    await page.goto(path);
    await expect(heading(page)).toBeVisible();
    expect(await top(heading(page)), path).toBeGreaterThanOrEqual(STATUS_BAR);
  }

  // Aujourd'hui's Réglages gear sits in the header, below the status bar too.
  await page.goto("/");
  expect(await top(page.getByTestId("today-settings"))).toBeGreaterThanOrEqual(STATUS_BAR);

  // An item detail: its back link and « Modifier » sit at the very top of the screen.
  await page.goto("/lists/books");
  await addItem(page, "book", "Les Années");
  await openItem(page, "Les Années");
  expect(await top(page.getByTestId("detail-edit"))).toBeGreaterThanOrEqual(STATUS_BAR);

  // Souvenirs: the month header pins at the inset, not under the status bar. A souvenir from
  // quick add gives the Fil de vie its first month.
  await page.goto("/souvenirs");
  await page.locator("[data-testid=nav-quick-add]:visible").click();
  await quickAdd.input(page).fill("Pique-nique au parc");
  const souvenirRow = quickAdd.manualRow(page, "souvenir");
  await quickAddAddButton(souvenirRow).click();
  await expect(souvenirRow).toHaveAttribute("data-state", "added");
  await closeQuickAdd(page);
  const month = page.getByTestId("timeline-month").first();
  await expect(month).toBeVisible();
  await month.evaluate((section) => {
    (section as HTMLElement).style.minHeight = "3000px";
    window.scrollTo(0, section.getBoundingClientRect().top + window.scrollY + 600);
  });
  const monthHeader = month.getByRole("heading", { level: 2 });
  await expect.poll(() => top(monthHeader)).toBeCloseTo(STATUS_BAR, 0);

  // The quick-add sheet never reaches under the status bar.
  await page.goto("/");
  await page.locator("[data-testid=nav-quick-add]:visible").click();
  await expect(quickAdd.sheet(page)).toBeVisible();
  expect(await top(quickAdd.sheet(page))).toBeGreaterThanOrEqual(STATUS_BAR);
});

test("the desktop sidebar fills the height below a tablet status bar", async ({ page }) => {
  const inset = 24;
  await simulateInsets(page, { "--safe-top": `${inset}px` });
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const sidebar = page.getByRole("complementary", { name: t("nav.sidebar") });
  await expect(sidebar).toBeVisible();
  expect(await top(sidebar)).toBe(inset);
  expect(await bottom(sidebar)).toBe(800);
  expect(await top(heading(page))).toBeGreaterThanOrEqual(inset);
});

test("the sign-in page fits the screen below the status bar without scrolling", async ({
  page,
}) => {
  await simulateInsets(page, { "--safe-top": `${STATUS_BAR}px` });
  await page.setViewportSize(PHONE);
  await page.goto("/sign-in");
  await expect(heading(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("quick add opens above the on-screen keyboard", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const email = uniqueEmail();
  const link = await requestMagicLink(page, email);
  // The app writes the keyboard variables from the real visual viewport (no keyboard here)…
  await page.goto(link);
  await Promise.all([
    page.waitForURL((url) => url.pathname !== "/auth/verify", { waitUntil: "load" }),
    page.getByRole("button", { name: t("verify.confirm") }).click(),
  ]);
  await expect
    .poll(() =>
      page.evaluate(() => [
        document.documentElement.style.getPropertyValue("--keyboard-inset"),
        document.documentElement.style.getPropertyValue("--vv-height"),
      ]),
    )
    .toEqual(["0px", `${PHONE.height}px`]);

  // …then the keyboard the iPhone would show: 336 px over the bottom, 508 px still visible.
  await simulateInsets(page, {
    "--safe-top": `${STATUS_BAR}px`,
    "--keyboard-inset": `${KEYBOARD}px`,
    "--vv-height": `${PHONE.height - KEYBOARD}px`,
  });
  await page.goto("/lists/shopping");
  await page.locator("[data-testid=nav-quick-add]:visible").click();
  const sheet = quickAdd.sheet(page);
  await expect(sheet).toBeVisible();
  await expect(quickAdd.input(page)).toBeFocused();
  await quickAdd.input(page).fill("Pain");
  const add = quickAddAddButton(quickAdd.manualRows(page).first());
  await expect(add).toBeVisible();

  const keyboardTop = PHONE.height - KEYBOARD;
  await expect.poll(() => bottom(sheet)).toBeCloseTo(keyboardTop, 0);
  expect(await top(sheet)).toBeGreaterThanOrEqual(STATUS_BAR);
  expect(await top(quickAdd.input(page))).toBeGreaterThanOrEqual(STATUS_BAR);
  expect(await bottom(quickAdd.input(page))).toBeLessThanOrEqual(keyboardTop);
  expect(await bottom(add)).toBeLessThanOrEqual(keyboardTop);
});
