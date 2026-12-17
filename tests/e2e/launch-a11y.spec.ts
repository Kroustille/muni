import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { openMagicLink, requestMagicLink, signIn, t, uniqueEmail } from "./list-helpers";
import { holdRequests, pathStartsWith } from "./slow-network-helpers";

/**
 * 023 T2327: the screens US1 adds or moves are accessible. axe (WCAG 2.1 AA, light and dark) on
 * the waiting screen (D5) and on the « Reconnecte-toi » banner shown over a page already on
 * screen; the waiting screen's fade is skipped under reduced motion; the banner's link is reached
 * by keyboard with a visible focus. Both messages go through one polite live region that is on
 * the page before they arrive: a region inserted already filled is often not read aloud, and the
 * banner now comes after the page (FR-002).
 */

test.use({ viewport: { width: 390, height: 844 } });

const baseURL = () => test.info().project.use.baseURL as string;
const sessionPath = () => pathStartsWith(baseURL(), "/api/auth/session");
const openingScreen = (page: Page) => page.getByTestId("session-opening");
const sessionStatus = (page: Page) => page.getByTestId("session-status");
const settingsLink = (page: Page) => page.getByRole("link", { name: t("nav.settings") });
const BANNER = '[data-testid="session-status"]';

/** The waiting screen's animation name (`none` when it does not move). */
function openingAnimation(page: Page): Promise<string> {
  return openingScreen(page).evaluate((element) => getComputedStyle(element).animationName);
}

/** A first sign-in whose session check never answers: the waiting screen stays on screen. */
async function onWaitingScreen(page: Page) {
  const link = await requestMagicLink(page, uniqueEmail());
  const check = await holdRequests(page.context(), { match: sessionPath(), forever: true });
  await openMagicLink(page, link);
  await expect(openingScreen(page)).toBeVisible();
  await expect(sessionStatus(page)).toHaveRole("status");
  await expect(sessionStatus(page)).toHaveText(t("session.opening"));
  return check;
}

test("the waiting screen passes axe in both themes and fades in gently", async ({ page }) => {
  const check = await onWaitingScreen(page);
  // A gentle fade where motion is welcome (checked before the scan turns animations off).
  expect(await openingAnimation(page)).not.toBe("none");
  // The mark is decorative; the polite status names what is happening.
  await expect(openingScreen(page).locator("img")).toHaveAttribute("alt", "");
  await expectNoSeriousA11yViolations(page);

  await check.release();
  await expect(settingsLink(page)).toBeVisible();
  // The same region stays, silent, for a later message.
  await expect(sessionStatus(page)).toBeAttached();
  await expect(sessionStatus(page)).toHaveText("");
});

test("under reduced motion the waiting screen appears without moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const check = await onWaitingScreen(page);
  expect(await openingAnimation(page)).toBe("none");
  expect(await openingScreen(page).evaluate((element) => getComputedStyle(element).opacity)).toBe(
    "1",
  );
  await check.release();
  await expect(settingsLink(page)).toBeVisible();
});

test("the re-auth banner over a page passes axe and its link takes a visible focus", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  let answer: () => void = () => {};
  const cue = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await context.route("**/api/auth/session", async (route) => {
    await cue;
    await route
      .fulfill({
        status: 401,
        contentType: "application/json",
        body: '{"error":"unauthenticated"}',
      })
      .catch(() => undefined);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();

  // The page is on screen with an empty live region, before the server answers.
  await expect(settingsLink(page)).toBeVisible();
  await expect(sessionStatus(page)).toHaveRole("status");
  await expect(sessionStatus(page)).toHaveText("");

  answer();
  await expect(sessionStatus(page)).toContainText(t("session.reauthMessage"));
  await expect(page.getByRole("link", { name: t("session.reauthLink") })).toBeVisible();
  await expect(settingsLink(page)).toBeVisible();
  await expect(page.locator(BANNER).locator("*").first()).toHaveCSS("animation-name", "none");

  await expectNoSeriousA11yViolations(page);
  // Tab reaches the banner's link (the walk fails when no control of the banner gets focus).
  await expectVisibleFocus(page, { include: BANNER });
});
