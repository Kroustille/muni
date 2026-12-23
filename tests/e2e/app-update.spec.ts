import { expect, test, type Page } from "@playwright/test";
import { shellUrl } from "../../src/composition/page-shells";
import { seedBareBook } from "./direct-edit-helpers";
import { itemTitle, signIn, t } from "./list-helpers";
import { pageTraffic, seenBy, TABS } from "./pages-from-device-helpers";
import { holdRequests, pathStartsWith } from "./slow-network-helpers";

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

/**
 * 023 US3 (scenario 3, SC-005, FR-008): the worker of a new build stores that build's pages and
 * deletes the previous build's when it activates, so after « Recharger » no page of the old build
 * is ever served with the new code. In one test server both builds share their code, so the old
 * build is what an older worker leaves behind: page caches named after it, its pages in the
 * precache, the shared page caches and navigation preload of the workers before 023. (The real
 * upgrades, the worker before 023 to this one and this one to a later build, were run by hand on
 * two builds served in turn: specs/023-ouverture-rapide/plan.md § One build at a time.)
 */
const OLD_BUILD = "older-build";
const OLD_PAGE = "<!doctype html><title>Muni</title><main>Ancienne version</main>";
const OLD_CACHES = [
  `pages-${OLD_BUILD}`,
  `pages-rsc-${OLD_BUILD}`,
  `pages-rsc-prefetch-${OLD_BUILD}`,
  "pages",
  "pages-rsc",
  "pages-rsc-prefetch",
];

async function leaveOlderBuildBehind(page: Page): Promise<void> {
  await page.evaluate(
    async ({ old, html, names, shell }) => {
      const oldPage = () =>
        new Response(html, { headers: { "content-type": "text/html", "x-muni-build": old } });
      for (const name of names) {
        const cache = await caches.open(name);
        for (const path of ["/", "/library", "/souvenirs", "/pratiques"]) {
          await cache.put(path, oldPage());
        }
      }
      const precache = (await caches.keys()).find((name) => name.includes("-precache-"));
      if (precache === undefined) throw new Error("no precache");
      for (const path of ["/library", shell]) {
        await (await caches.open(precache)).put(`${path}?__WB_REVISION__=${old}`, oldPage());
      }
      const registration = await navigator.serviceWorker.ready;
      await registration.navigationPreload.enable();
    },
    { old: OLD_BUILD, html: OLD_PAGE, names: OLD_CACHES, shell: shellUrl("/items/[id]") },
  );
}

/** Every build script of the page is listed by the worker that controls it: one build only. */
async function scriptsOfActiveWorkerBuild(
  page: Page,
): Promise<{ scripts: number; foreign: string[] }> {
  return page.evaluate(async () => {
    const scriptURL = navigator.serviceWorker.controller?.scriptURL;
    if (!scriptURL) throw new Error("no controller");
    const url = new URL(scriptURL);
    url.searchParams.set("muni-build-check", String(Date.now()));
    const source = await (await fetch(url, { cache: "no-store" })).text();
    const scripts = [...document.scripts]
      .map((script) => script.src && new URL(script.src, location.origin))
      .filter((src): src is URL => !!src && src.pathname.startsWith("/_next/static/"))
      .map((src) => src.pathname);
    const listed = (path: string) =>
      [path, decodeURI(path), encodeURI(decodeURI(path))].some((s) => source.includes(s));
    return { scripts: scripts.length, foreign: scripts.filter((path) => !listed(path)) };
  });
}

test("after « Recharger », every tab runs the new build and the old build's pages are gone", async ({
  page,
}) => {
  await controlWorkerApi(page, { blockWorker: false });
  await signInControlled(page);
  await leaveOlderBuildBehind(page);

  // A new build is deployed while the app is open: its worker installs and takes over.
  await deployWhileOpen(page);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await expect(banner(page)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => controllerScript(page), { timeout: 15_000 }).toMatch(/deploy=next$/);

  await Promise.all([
    page.waitForEvent("load"),
    banner(page)
      .getByRole("button", { name: t("appUpdate.reload") })
      .click(),
  ]);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await afterRender(page);
  await expect(banner(page)).toHaveCount(0);

  // The old build's stored pages went when the new worker activated; its own are there.
  await expect
    .poll(async () =>
      (await page.evaluate(() => caches.keys())).filter((name) => OLD_CACHES.includes(name)),
    )
    .toEqual([]);
  const precache = await page.evaluate(async () => {
    const name = (await caches.keys()).find((key) => key.includes("-precache-"))!;
    return (await (await caches.open(name)).keys()).map((request) => request.url);
  });
  expect(precache.filter((url) => url.includes(OLD_BUILD))).toEqual([]);
  expect(precache.some((url) => new URL(url).pathname === "/library")).toBe(true);
  expect(
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then((r) => r.navigationPreload.getState()),
    ),
  ).toMatchObject({ enabled: false });

  // Every tab, switched to and opened in full: the new build's page, with its code only.
  for (const tab of [...TABS.slice(1), TABS[0]]) {
    await page.getByTestId(`nav-slot-${tab.slot}`).click();
    await expect(tab.shown(page)).toBeVisible();
    await expect(page.getByText("Ancienne version")).toHaveCount(0);
  }
  for (const tab of TABS) {
    await page.goto(tab.path);
    await expect(tab.shown(page)).toBeVisible();
    await expect(page.getByText("Ancienne version")).toHaveCount(0);
    const { scripts, foreign } = await scriptsOfActiveWorkerBuild(page);
    expect(scripts, tab.path).toBeGreaterThan(0);
    expect(foreign, tab.path).toEqual([]);
  }
  // A detail page's shell too (2026-12-23).
  const book = await seedBareBook(page, "Jacaranda");
  await page.goto(`/items/${book.id}`);
  await expect(itemTitle(page)).toHaveText("Jacaranda");
  const { scripts, foreign } = await scriptsOfActiveWorkerBuild(page);
  expect(scripts).toBeGreaterThan(0);
  expect(foreign).toEqual([]);
});

/**
 * The newer worker waits while the one in control still answers a request of an open page (the
 * page, then, still runs the old build). Meanwhile that older worker may answer a page opened or
 * reloaded (« Recharger »): it gets the newer build from the network, as before 023, and the
 * stored page only when the network fails.
 */
test("while a newer build waits, a page opens it from the network, or from the device offline", async ({
  page,
  context,
  baseURL,
}) => {
  await controlWorkerApi(page, { blockWorker: false });
  await signInControlled(page);

  const busy = await holdRequests(context, {
    match: pathStartsWith(baseURL ?? "", "/e2e-busy"),
    forever: true,
  });
  const network = seenBy(pageTraffic(baseURL));
  const seen = await holdRequests(context, { match: network.match, delayMs: 0 });
  // The worker in control is answering a request: the newer one installs, then waits. Awaited
  // after its release below, so it never outlives the test (a pending `evaluate` fails it).
  const busyFetch = page.evaluate(() =>
    fetch("/e2e-busy").then(
      () => undefined,
      () => undefined,
    ),
  );
  try {
    await expect.poll(() => busy.count()).toBe(1);
    await page.evaluate(() => {
      sessionStorage.setItem("e2e-deployed", "next");
      return navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(() => undefined);
    });
    const waitingWorker = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return registration?.waiting?.scriptURL ?? null;
      });
    await expect.poll(waitingWorker, { timeout: 15_000 }).toMatch(/deploy=next$/);

    // Another window opens the app: the page comes from the network.
    const other = await context.newPage();
    await controlWorkerApi(other, { blockWorker: true });
    network.seen.length = 0;
    await other.goto("/library");
    await expect(TABS[1].shown(other)).toBeVisible();
    expect(network.seen.filter((r) => r.document).map((r) => r.path)).toEqual(["/library"]);
    expect(await waitingWorker()).toMatch(/deploy=next$/);

    // A link with a period (027) too: this build stored its page, but the newer one goes first.
    network.seen.length = 0;
    await other.goto("/souvenirs?month=2026-03");
    await expect(TABS[2].shown(other)).toBeVisible();
    expect(network.seen.filter((r) => r.document).map((r) => r.path + r.search)).toEqual([
      "/souvenirs?month=2026-03",
    ]);
    expect(await waitingWorker()).toMatch(/deploy=next$/);

    // A book's page (2026-12-23): this build stored its route's shell, the newer one goes first.
    const book = await seedBareBook(other, "Jacaranda");
    network.seen.length = 0;
    await other.goto(`/items/${book.id}`);
    await expect(itemTitle(other)).toHaveText("Jacaranda");
    expect(network.seen.filter((r) => r.document).map((r) => r.path)).toEqual([
      `/items/${book.id}`,
    ]);
    expect(await waitingWorker()).toMatch(/deploy=next$/);

    // Offline: the stored page, without and with a period, and the book's shell.
    await context.setOffline(true);
    await other.goto(`/items/${book.id}`);
    await expect(itemTitle(other)).toHaveText("Jacaranda");
    for (const path of ["/souvenirs", "/souvenirs?month=2026-02"]) {
      await other.goto(path);
      await expect(TABS[2].shown(other)).toBeVisible();
    }
    await context.setOffline(false);
    await other.close();
  } finally {
    await context.setOffline(false);
    await seen.release();
    await busy.release();
    await busyFetch.catch(() => undefined);
  }
});
