import { expect, test, type Page } from "@playwright/test";
import { signIn, t } from "./list-helpers";

/**
 * « Une nouvelle version de Muni est prête. » An installed app left open keeps its old code until
 * a full reload. The shell asks the browser for a new worker when the page comes back to the
 * foreground (at most every 15 min); with skipWaiting + clientsClaim the new worker takes over
 * the open page (`controllerchange`) and the banner offers « Recharger ». The first install
 * also fires `controllerchange`, on a page nothing controlled: no banner then.
 */

test.use({ viewport: { width: 390, height: 844 } });

type WorkerControls = Window & {
  /** `registration.update()` calls made by the page. */
  __updateChecks?: number;
  /** Set by a test: from now on the server "serves" a new sw.js. */
  __deployed?: boolean;
  /** Unset while a test keeps the page free of any worker. */
  __workerAllowed?: boolean;
};

/**
 * The browser fetches the worker script itself, out of Playwright's reach, so a deploy is
 * simulated one level up: once `__deployed` is set, the page's worker API resolves sw.js to
 * a new script URL (same file, `?deploy=next`). The browser then installs a genuinely new
 * worker, which takes over through skipWaiting + clientsClaim, as after a real deploy; later
 * loads keep resolving to it, so a reload runs the new version and is not offered again.
 */
async function controlWorkerApi(page: Page, options: { blockWorker: boolean }): Promise<void> {
  await page.addInitScript(({ blockWorker }) => {
    const w = window as WorkerControls;
    w.__workerAllowed = !blockWorker;
    w.__updateChecks = 0;
    const deployed = () => {
      try {
        return w.__deployed === true || sessionStorage.getItem("e2e-deployed") === "next";
      } catch {
        return false;
      }
    };
    const register = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = function (url, options) {
      if (!w.__workerAllowed) return Promise.reject(new Error("e2e: no worker yet"));
      const script = String(url);
      const next = deployed() && script.endsWith("/sw.js") ? `${script}?deploy=next` : script;
      return register.call(this, next, options);
    };
    const update = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = function () {
      w.__updateChecks = (w.__updateChecks ?? 0) + 1;
      if (!deployed()) return update.call(this);
      return navigator.serviceWorker.register("/sw.js", { scope: "/" });
    };
  }, options);
}

async function deployNextVersion(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as WorkerControls).__deployed = true;
    sessionStorage.setItem("e2e-deployed", "next");
  });
}

const banner = (page: Page) => page.getByTestId("app-update-banner");
const controllerScript = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null);
const updateChecks = (page: Page) =>
  page.evaluate(() => (window as WorkerControls).__updateChecks ?? 0);

/** Lets React render whatever the last event changed before a negative assertion. */
const afterRender = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((resolve) => setTimeout(() => requestAnimationFrame(() => resolve()), 50)),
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
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  if ((await controllerScript(page)) === null) await page.reload();
  await expect.poll(() => controllerScript(page)).toMatch(/\/sw\.js$/);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await deployNextVersion(page);

  // Back within 15 minutes of the page load: no check yet.
  await page.clock.fastForward("10:00");
  await leaveAndComeBack(page);
  expect(await updateChecks(page)).toBe(0);
  await expect(banner(page)).toHaveCount(0);

  await page.clock.fastForward("06:00");
  await leaveAndComeBack(page);
  expect(await updateChecks(page)).toBe(1);

  await expect(banner(page)).toBeVisible({ timeout: 15_000 });
  expect(await controllerScript(page)).toMatch(/\?deploy=next$/);
  await expect(banner(page).getByRole("status")).toHaveText(t("appUpdate.ready"));
  await expectClearOfTabBar(page);

  // Never reloads by itself (the user may be typing): only « Recharger » does.
  await page.evaluate(() => {
    (window as Window & { beforeReload?: boolean }).beforeReload = true;
  });
  const reload = banner(page).getByRole("button", { name: t("appUpdate.reload") });
  await reload.focus();
  await expect(reload).toBeFocused();
  await Promise.all([page.waitForEvent("load"), reload.click()]);

  await expect(page.getByTestId("today-greeting")).toBeVisible();
  expect(
    await page.evaluate(() => (window as Window & { beforeReload?: boolean }).beforeReload),
  ).toBeUndefined();
  // The reloaded page registers sw.js again: same version, so nothing installs or is offered.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration !== undefined && !registration.installing && !registration.waiting;
      }),
    )
    .toBe(true);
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

  // The same page, later: a deploy takes over and is offered; « Plus tard » hides it.
  await deployNextVersion(page);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await expect(banner(page)).toBeVisible({ timeout: 15_000 });

  await banner(page).getByRole("button", { name: t("appUpdate.dismiss") }).click();
  await expect(banner(page)).toHaveCount(0);
});
