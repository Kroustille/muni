import { expect, test } from "@playwright/test";

import { requestMagicLink as requestLink, signIn, t, uniqueEmail } from "./list-helpers";

test("signs in with a magic link read through the Mailpit API", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
});

test("a used magic link shows the expired or used message", async ({ page }) => {
  const link = await requestLink(page, uniqueEmail());
  await page.goto(link);
  await expect(page).toHaveURL("/");
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText(t("signIn.linkExpired"))).toBeVisible();
});

test("an invalid magic link shows the expired or used message", async ({ page }) => {
  await page.goto("/auth/verify?token=not-a-real-token");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText(t("signIn.linkExpired"))).toBeVisible();
});

test("never signed in and offline, the sign-in screen explains the need to connect", async ({
  page,
  context,
}) => {
  await page.goto("/sign-in");
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(t("signIn.offline"))).toBeVisible();
});

test("reloading offline after sign-in opens the app", async ({ page, context }) => {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
});

test("an expired session does not block local data", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
  );
  await page.reload();
  await expect(page).not.toHaveURL(/\/sign-in/);
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
});

test("signs out from settings", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: t("nav.settings") }).click();
  await expect(page).toHaveURL(/\/settings/);
  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  const session = await page.request.get("/api/auth/session");
  expect(session.status()).toBe(401);
});
