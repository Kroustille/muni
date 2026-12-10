import { expect, test, type Page } from "@playwright/test";

import { clearMailFor, mailpitUrl, openMagicLink, t, uniqueEmail } from "./list-helpers";

/** Tolerance between this machine's clock and Mailpit's (container) clock. */
const MAILPIT_CLOCK_SKEW_MS = 2_000;

type SignInMail = { code: string; link: string };

/**
 * Newest sign-in mail sent to exactly `email` at or after `since`, read through the Mailpit
 * API (this recipient only, never the whole inbox). `notCode` waits past an older mail.
 */
async function readSignInMail(email: string, since: number, notCode?: string): Promise<SignInMail> {
  const search = `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const { messages } = (await (await fetch(search)).json()) as {
      messages: { ID: string; Created: string; To: { Address: string }[] }[];
    };
    const mine = messages.find(
      (message) =>
        message.To.some((to) => to.Address.toLowerCase() === email.toLowerCase()) &&
        Date.parse(message.Created) >= since - MAILPIT_CLOCK_SKEW_MS,
    );
    if (mine) {
      const { Text } = (await (await fetch(`${mailpitUrl}/api/v1/message/${mine.ID}`)).json()) as {
        Text: string;
      };
      // The code stands alone on its line, grouped by three: « 482 913 ».
      const code = Text.match(/^(\d{3}) (\d{3})\r?$/m);
      const link = Text.match(/https?:\/\/\S+\/auth\/verify\?token=[^\s>"')]+/);
      if (code && link && `${code[1]}${code[2]}` !== notCode) {
        return { code: `${code[1]}${code[2]}`, link: link[0] };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code received for ${email}`);
}

/** Asks for a code on /sign-in and returns the mail; the page stays on the code step. */
async function requestCode(page: Page, email: string): Promise<SignInMail> {
  await clearMailFor(email);
  await page.goto("/sign-in");
  await page.getByLabel(t("signIn.email")).fill(email);
  const since = Date.now();
  await page.getByRole("button", { name: t("signIn.sendLink") }).click();
  await expect(page.getByText(t("signIn.linkSent"))).toBeVisible();
  return readSignInMail(email, since);
}

const codeField = (page: Page) => page.getByLabel(t("signIn.code"));
const submitCode = (page: Page) => page.getByRole("button", { name: t("signIn.codeSubmit") });

/** Another code than `code`: same length, last digits shifted. */
const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

test("signs in with the code from the mail, without leaving the page", async ({ page }) => {
  const email = uniqueEmail();
  const { code } = await requestCode(page, email);

  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await expect(codeField(page)).toHaveAttribute("inputmode", "numeric");
  await expect(codeField(page)).toHaveAttribute("autocomplete", "one-time-code");
  await expect(codeField(page)).toBeFocused();

  // Pasted as the mail shows it, grouped by three.
  await codeField(page).fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await expect(codeField(page)).toHaveValue(code);
  await submitCode(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible();
  const session = await page.request.get("/api/auth/session");
  expect(await session.json()).toMatchObject({ email });
});

test("a resent code replaces the previous one", async ({ page }) => {
  const email = uniqueEmail();
  const first = await requestCode(page, email);

  const since = Date.now();
  await page.getByRole("button", { name: t("signIn.resendCode") }).click();
  await expect(page.getByText(t("signIn.codeResent"))).toBeVisible();
  const second = await readSignInMail(email, since, first.code);

  await codeField(page).fill(first.code);
  await submitCode(page).click();
  await expect(page.getByRole("alert").filter({ hasText: t("signIn.codeInvalid") })).toBeVisible();

  await codeField(page).fill(second.code);
  await submitCode(page).click();
  await expect(page).toHaveURL("/");
});

test("the code step goes back to the address", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in");
  await page.getByLabel(t("signIn.email")).fill(email);
  await page.getByRole("button", { name: t("signIn.sendLink") }).click();
  await expect(page.getByText(t("signIn.linkSent"))).toBeVisible();

  await page.getByRole("button", { name: t("signIn.otherAddress") }).click();

  await expect(page.getByLabel(t("signIn.email"))).toHaveValue(email);
  await expect(page.getByRole("button", { name: t("signIn.sendLink") })).toBeEnabled();
  // Changing the address forgets the pending code: no shortcut back to it.
  await expect(page.getByRole("button", { name: t("signIn.haveCode") })).toHaveCount(0);
});

test("after 5 wrong codes, even the right code and the link are refused", async ({ page }) => {
  const email = uniqueEmail();
  const { code, link } = await requestCode(page, email);

  for (let attempt = 1; attempt <= 5; attempt++) {
    await codeField(page).fill(wrongCode(code));
    await submitCode(page).click();
    const message = attempt < 5 ? t("signIn.codeInvalid") : t("signIn.codeTooManyTries");
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  }
  await expect(codeField(page)).toBeDisabled();

  // Reloaded (as iOS may do while Mail is open), the screen offers the code step again.
  await page.reload();
  await expect(page.getByLabel(t("signIn.email"))).toHaveValue(email);
  await page.getByRole("button", { name: t("signIn.haveCode") }).click();
  await codeField(page).fill(code);
  await submitCode(page).click();

  await expect(page.getByRole("alert").filter({ hasText: t("signIn.codeInvalid") })).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
  await page.goto(link);
  await expect(page).toHaveURL(/\/sign-in\?error=invalid_link/);
});

test("the code is refused once the link was used", async ({ page }) => {
  const email = uniqueEmail();
  const { code, link } = await requestCode(page, email);
  await openMagicLink(page, link);
  await expect(page).toHaveURL("/");
  await page.context().clearCookies();

  const response = await page.request.post("/api/auth/magic-link/code", {
    data: { email, code },
    headers: { origin: new URL(page.url()).origin },
  });

  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: "invalid_code" });
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
});

test("another site cannot post a code", async ({ page }) => {
  const email = uniqueEmail();
  const { code } = await requestCode(page, email);

  const response = await page.request.post("/api/auth/magic-link/code", {
    data: { email, code },
    headers: { origin: "https://evil.example" },
  });

  expect(response.status()).toBe(403);
  // The code survived: typed on the page, it still signs in.
  await codeField(page).fill(code);
  await submitCode(page).click();
  await expect(page).toHaveURL("/");
});
