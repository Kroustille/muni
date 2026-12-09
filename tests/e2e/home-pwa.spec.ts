import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn, t } from "./list-helpers";

async function bodyBackground(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

test.beforeEach(async ({ request }) => {
  const mailpit = process.env.MAILPIT_URL ?? "http://localhost:8025";
  await request.delete(`${mailpit}/api/v1/messages`).catch(() => undefined);
});

/** Aube "brume" page ground (016), light and dark. */
const AUBE_LIGHT_BG = "rgb(244, 243, 248)";
const AUBE_DARK_BG = "rgb(17, 18, 30)";

test("follows the system color scheme for light and dark theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  await expect(await bodyBackground(page)).toBe(AUBE_DARK_BG);

  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(await bodyBackground(page)).toBe(AUBE_LIGHT_BG);
});

test("applies forced light and dark themes from settings", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await signIn(page);
  await page.goto("/settings");

  await page.getByRole("button", { name: fr["settings.theme.light"], pressed: false }).click();
  await expect(await bodyBackground(page)).toBe(AUBE_LIGHT_BG);

  await page.getByRole("button", { name: fr["settings.theme.dark"], pressed: false }).click();
  await expect(await bodyBackground(page)).toBe(AUBE_DARK_BG);

  await page.getByRole("button", { name: fr["settings.theme.system"], pressed: false }).click();
  await expect(await bodyBackground(page)).toBe(AUBE_DARK_BG);
});

test("serves a standalone French PWA manifest", async ({ page, request }) => {
  await signIn(page);
  const manifestUrl = new URL("/manifest.webmanifest", page.url()).toString();
  const response = await request.get(manifestUrl);
  expect(response.ok()).toBeTruthy();

  const manifest = (await response.json()) as {
    name?: string;
    display?: string;
    icons?: { src: string }[];
    theme_color?: string;
    background_color?: string;
  };
  expect(manifest.name).toBe(fr["app.name"]);
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons?.length).toBeGreaterThan(0);
  expect(manifest.theme_color).toBe("#f4f3f8");
  expect(manifest.background_color).toBe("#f4f3f8");
});

test("registers a service worker that controls the app", async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready);

  const controlled = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration?.active);
  });
  expect(controlled).toBe(true);
});

test("reloads Aujourd'hui offline after the shell is cached", async ({ page, context }) => {
  await signIn(page);
  // The welcome card is read from IndexedDB: it showing offline proves the local read works.
  await expect(page.getByTestId("today-welcome")).toBeVisible();

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();

  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await expect(page.getByTestId("today-capture")).toBeVisible();
  await expect(page.getByTestId("today-welcome")).toBeVisible();
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
});
