import { expect, test, type Page } from "@playwright/test";
import { signIn, t } from "./list-helpers";

/**
 * « Une nouvelle version de Muni est prête. » An installed app left open keeps its old code until
 * a full reload. The shell asks the browser for a new worker when the page comes back to the
 * foreground (at most every 15 min). Once a newer worker is installed or takes over (skipWaiting
 * + clientsClaim), the banner offers « Recharger », but only if that worker's build is not the
 * one the page runs: the first install and a cold start after a deploy stay quiet.
 */

test.use({ viewport: { width: 390, height: 844 } });

type WorkerControls = Window & {
  /** `registration.update()` calls made by the page. */
  __updateChecks?: number;
  /** Fetches of a worker script to compare its build with the page's. */
  __buildChecks?: number;
  /** Set by a test on a page loaded before the deploy: its code is now the older build. */
  __deployed?: boolean;
  /** Unset while a test keeps the page free of any worker. */
  __workerAllowed?: boolean;
};

/**
 * The browser fetches the worker script itself, out of Playwright's reach, so a deploy is
 * simulated one level up:
 * - the server "serves" a new worker (sessionStorage flag, so it survives reloads): the page's
 *   worker API resolves sw.js to a new script URL (same file, `?deploy=next`); the browser then
 *   installs a genuinely new worker, which takes over through skipWaiting + clientsClaim;
 * - that worker is "another build" only for a page loaded before the deploy (`__deployed`, lost
 *   on reload): its build check gets a manifest without the page's scripts. A reloaded page
 *   reads the real sw.js, which lists its scripts: it runs the new version.
 */
async function controlWorkerApi(page: Page, options: { blockWorker: boolean }): Promise<void> {
  await page.addInitScript(({ blockWorker }) => {
    const w = window as WorkerControls;
    w.__workerAllowed = !blockWorker;
    w.__updateChecks = 0;
    w.__buildChecks = 0;
    const serverDeployed = () => {
      try {
        return sessionStorage.getItem("e2e-deployed") === "next";
      } catch {
        return false;
      }
    };
    const register = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = function (url, options) {
      if (!w.__workerAllowed) return Promise.reject(new Error("e2e: no worker yet"));
      const script = String(url);
      const next = serverDeployed() && script.endsWith("/sw.js") ? `${script}?deploy=next` : script;
      return register.call(this, next, options);
    };
    const update = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = function () {
      w.__updateChecks = (w.__updateChecks ?? 0) + 1;
      if (!serverDeployed()) return update.call(this);
      return navigator.serviceWorker.register("/sw.js", { scope: "/" });
    };
    const realFetch = window.fetch;
    window.fetch = function (input, init) {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("muni-build-check")) return realFetch.call(this, input, init);
      w.__buildChecks = (w.__buildChecks ?? 0) + 1;
      if (!w.__deployed) return realFetch.call(this, input, init);
      return Promise.resolve(
        new Response("self.__SW_MANIFEST=[{'url':'/_next/static/chunks/webpack-next.js'}]"),
      );
    };
  }, options);
}

/** A deploy while this page is open: its code is now the older build. */
async function deployWhileOpen(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as WorkerControls).__deployed = true;
    sessionStorage.setItem("e2e-deployed", "next");
  });
}

const banner = (page: Page) => page.getByTestId("app-update-banner");
const controllerScript = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null);
const counter = (page: Page, name: "__updateChecks" | "__buildChecks") =>
  page.evaluate((key) => (window as WorkerControls)[key] ?? 0, name);

async function signInControlled(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  if ((await controllerScript(page)) === null) await page.reload();
  await expect.poll(() => controllerScript(page)).toMatch(/\/sw\.js$/);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
}

/** Lets React render whatever the last event changed before a negative assertion. */
const afterRender = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => setTimeout(() => requestAnimationFrame(() => resolve()), 50)),
  );

/** The user switches to another app, then comes back (headless pages never hide by themselves). */
async function leaveAndComeBack(page: Page): Promise<void> {
  await page.evaluate(() => {
    let state: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

async function expectClearOfTabBar(page: Page): Promise<void> {
  const bar = await banner(page).boundingBox();
  const nav = await page.getByRole("navigation", { name: t("nav.bottom") }).boundingBox();
  const plus = await page.getByTestId("nav-quick-add").boundingBox();
  if (bar === null || nav === null || plus === null) throw new Error("banner or tab bar missing");
  expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y);
  expect(bar.y + bar.height).toBeLessThanOrEqual(plus.y);
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(390);
}

test("an open app coming back to the foreground offers « Recharger » for a new version", async ({
  page,
}) => {
  await page.clock.install();
  await controlWorkerApi(page, { blockWorker: false });
  await signInControlled(page);
  await deployWhileOpen(page);

  // Back within 15 minutes of the page load: no check yet.
  await page.clock.fastForward("10:00");
  await leaveAndComeBack(page);
  expect(await counter(page, "__updateChecks")).toBe(0);
  await expect(banner(page)).toHaveCount(0);

  await page.clock.fastForward("06:00");
  await leaveAndComeBack(page);
  expect(await counter(page, "__updateChecks")).toBe(1);

  await expect(banner(page)).toBeVisible({ timeout: 15_000 });
  await expect(banner(page).getByRole("status")).toHaveText(t("appUpdate.ready"));
  await expectClearOfTabBar(page);

  await expect(banner(page).getByRole("button", { name: t("appUpdate.reload") })).toBeVisible();
  await expect(banner(page).getByRole("button", { name: t("appUpdate.dismiss") })).toBeVisible();
  // « Recharger » has its own test below. Here the new worker is still waiting: while a
  // signed-in page is open it does not take over (a plain reload then hands it control in
  // Chromium, but under Playwright's worker instrumentation that navigation hangs).
});

test("« Recharger » reloads the app, and only when tapped", async ({ page }) => {
  await controlWorkerApi(page, { blockWorker: false });
  await signInControlled(page);
  // This page now runs the older build (the server side of the deploy is not needed here).
  await page.evaluate(() => {
    (window as WorkerControls).__deployed = true;
    (window as Window & { beforeReload?: boolean }).beforeReload = true;
  });

  // A newer build takes over the open page (the takeover itself is covered above).
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
  await expect(banner(page)).toBeVisible();

  // Never reloads by itself: the user may be typing.
  await page.waitForTimeout(1_000);
  expect(
    await page.evaluate(() => (window as Window & { beforeReload?: boolean }).beforeReload),
  ).toBe(true);

  const reload = banner(page).getByRole("button", { name: t("appUpdate.reload") });
  await reload.focus();
  await expect(reload).toBeFocused();
  await Promise.all([page.waitForEvent("load"), page.keyboard.press("Enter")]);

  await expect(page.getByTestId("today-greeting")).toBeVisible();
  expect(
    await page.evaluate(() => (window as Window & { beforeReload?: boolean }).beforeReload),
  ).toBeUndefined();
  await afterRender(page);
  await expect(banner(page)).toHaveCount(0);
});

test("a cold start after a deploy stays quiet when the new worker takes over", async ({ page }) => {
  await controlWorkerApi(page, { blockWorker: false });
  await signInControlled(page);

  // The page already loaded the new code; the browser's own check now installs its worker.
  await page.evaluate(() => {
    sessionStorage.setItem("e2e-deployed", "next");
    return navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => undefined);
  });
  await expect.poll(() => counter(page, "__buildChecks"), { timeout: 15_000 }).toBeGreaterThan(0);
  await afterRender(page);
  await expect(banner(page)).toHaveCount(0);
});

test("a first visit stays quiet when the worker first takes control; a later deploy is offered", async ({
  page,
}) => {
  // The app is open with no worker yet, as on a first visit.
  await controlWorkerApi(page, { blockWorker: true });
  await signIn(page);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  expect(await controllerScript(page)).toBeNull();

  // The first install claims the open page: `controllerchange` fires, nothing is offered.
  const firstChange = page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true,
        }),
      ),
  );
  await page.evaluate(() => {
    (window as WorkerControls).__workerAllowed = true;
    return navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => undefined);
  });
  await firstChange;
  expect(await controllerScript(page)).toMatch(/\/sw\.js$/);
  await afterRender(page);
  await expect(banner(page)).toHaveCount(0);
  expect(await counter(page, "__buildChecks")).toBe(0);

  // The same page, later: a deploy is offered; « Plus tard » hides it.
  await deployWhileOpen(page);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await expect(banner(page)).toBeVisible({ timeout: 15_000 });

  await banner(page)
    .getByRole("button", { name: t("appUpdate.dismiss") })
    .click();
  await expect(banner(page)).toHaveCount(0);
});
