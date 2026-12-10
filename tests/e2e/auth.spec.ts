import { expect, test } from "@playwright/test";

import {
  openMagicLink,
  requestMagicLink as requestLink,
  signIn,
  t,
  uniqueEmail,
} from "./list-helpers";

test("signs in with a magic link read through the Mailpit API", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
});

test("opening a magic link only asks to confirm; the button signs in", async ({ page }) => {
  const email = uniqueEmail();
  const link = await requestLink(page, email);

  // What a mail scanner does: GET the link, twice. Nothing is consumed, nobody is signed in.
  await page.goto(link);
  await page.reload();
  await expect(page).toHaveURL(/\/auth\/verify\?token=/);
  await expect(page.getByText(t("verify.signInAs").replace("{email}", "").trim())).toBeVisible();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);

  await page.getByRole("button", { name: t("verify.confirm") }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
  const session = await page.request.get("/api/auth/session");
  expect(await session.json()).toMatchObject({ email });
});

test("a used magic link shows the expired or used message", async ({ page }) => {
  const link = await requestLink(page, uniqueEmail());
  await openMagicLink(page, link);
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

test("another site cannot post a magic link token or request links", async ({ page }) => {
  const link = await requestLink(page, uniqueEmail());
  const token = new URL(link).searchParams.get("token") as string;

  const confirm = await page.request.post("/auth/verify/confirm", {
    form: { token },
    headers: { origin: "https://evil.example" },
    maxRedirects: 0,
  });
  const magicLink = await page.request.post("/api/auth/magic-link", {
    data: { email: uniqueEmail() },
    headers: { origin: "https://evil.example" },
  });

  expect(confirm.status()).toBe(403);
  expect(magicLink.status()).toBe(403);
  // The token survived: the real page still offers to sign in.
  await openMagicLink(page, link);
  await expect(page).toHaveURL("/");
});

test("an email that may not sign up sees a calm notice, and a failed Google sign-in an error", async ({
  page,
}) => {
  await page.goto("/sign-in?error=not_allowed");
  await expect(page.getByText(t("signIn.notAllowed"))).toBeVisible();
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();

  await page.goto("/sign-in?error=google_failed");
  await expect(page.getByRole("alert").filter({ hasText: t("signIn.error") })).toBeVisible();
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
