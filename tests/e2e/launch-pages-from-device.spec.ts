import { expect, test } from "@playwright/test";

import { listTitle } from "./list-helpers";
import {
  buildIdOf,
  cachedPaths,
  deviceWithCurrentBuild,
  pageTraffic,
  precacheName,
  seenBy,
  signInWithWorker,
  TABS,
} from "./pages-from-device-helpers";
import { holdRequests } from "./slow-network-helpers";

/**
 * 023 US3: the pages of the current build open from the device. The worker stores the build's
 * static pages when it installs, and the router's prefetches the first time they come; a page
 * the device has never waits for the network, on 4G as offline. Timings: `pages-perf.spec.ts`.
 */

test.use({ viewport: { width: 390, height: 844 } });

test("a cold launch and the four tabs open from the device while every page request is held", async ({
  page,
  context,
  baseURL,
  request,
}) => {
  await deviceWithCurrentBuild(page, request);

  // 4G that never answers a page request.
  const { match, seen } = seenBy(pageTraffic(baseURL));
  const held = await holdRequests(context, { match, forever: true });
  try {
    const launched = await context.newPage();
    await launched.goto("/");
    await expect(TABS[0].shown(launched)).toBeVisible();
    for (const tab of [...TABS.slice(1), TABS[0]]) {
      await launched.getByTestId(`nav-slot-${tab.slot}`).click();
      await expect(tab.shown(launched)).toBeVisible();
      await expect(launched).toHaveURL(new RegExp(`${tab.path}$`));
    }
    // Nothing of the four tabs went to the network (other links' prefetches may).
    const tabPaths: string[] = TABS.map((tab) => tab.path);
    expect(seen.filter((r) => r.document)).toEqual([]);
    expect(seen.filter((r) => tabPaths.includes(r.path))).toEqual([]);
    await launched.close();
  } finally {
    await held.release();
  }
});

test("a query still asks the network; a page never stored waits for it, a stored one 2 s at most", async ({
  page,
  context,
  baseURL,
}) => {
  await signInWithWorker(page);

  // A page with a dynamic segment, opened once online: the worker keeps a copy of this build.
  await page.goto("/lists/books");
  await expect(page.getByRole("heading", { name: listTitle("books") })).toBeVisible();
  await page.waitForFunction(async () => (await caches.match(location.href)) !== undefined);

  const { match, seen } = seenBy(pageTraffic(baseURL));
  const held = await holdRequests(context, { match, forever: true });
  try {
    // Asked of the network first, then answered from the copy while the network never answers.
    await page.goto("/lists/books");
    await expect(page.getByRole("heading", { name: listTitle("books") })).toBeVisible();
    expect(seen.filter((r) => r.document).map((r) => r.path)).toEqual(["/lists/books"]);
  } finally {
    await held.release();
  }

  // A page never stored waits for the network (as before 023): shown only once it answers.
  const holdMs = 4_000;
  const slow = seenBy(pageTraffic(baseURL));
  const delayed = await holdRequests(context, { match: slow.match, delayMs: holdMs });
  try {
    const started = Date.now();
    await page.goto("/lists/movies", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: listTitle("movies") })).toBeVisible();
    expect(Date.now() - started).toBeGreaterThanOrEqual(holdMs);

    // The stored pages are the build's exact URLs: a query is another page, asked of the network.
    await page.goto("/?from=e2e", { timeout: 15_000 });
    await expect(page.getByTestId("today-greeting")).toBeVisible();
    expect(slow.seen.filter((r) => r.document).map((r) => r.path + r.search)).toEqual([
      "/lists/movies",
      "/?from=e2e",
    ]);
  } finally {
    await delayed.release();
  }
});

test("offline, a cold launch and the four tabs open from the device", async ({ page, context }) => {
  await signInWithWorker(page);
  await page.goto("/lists/books");
  await expect(page.getByRole("heading", { name: listTitle("books") })).toBeVisible();
  await page.waitForFunction(async () => (await caches.match(location.href)) !== undefined);
  await page.goto("/");
  await expect(page.getByTestId("today-greeting")).toBeVisible();

  await context.setOffline(true);
  try {
    const launched = await context.newPage();
    await launched.goto("/");
    await expect(TABS[0].shown(launched)).toBeVisible();
    for (const tab of TABS.slice(1)) {
      await launched.getByTestId(`nav-slot-${tab.slot}`).click();
      await expect(tab.shown(launched)).toBeVisible();
    }
    // Each tab opened in full, even one never opened so, and a page kept from an earlier visit.
    for (const tab of TABS) {
      await launched.goto(tab.path);
      await expect(tab.shown(launched)).toBeVisible();
    }
    await launched.goto("/lists/books");
    await expect(launched.getByRole("heading", { name: listTitle("books") })).toBeVisible();
    await launched.close();
  } finally {
    await context.setOffline(false);
  }
});

test("the worker stores every static page of its build, and no navigation preload", async ({
  page,
  request,
}) => {
  await signInWithWorker(page);
  const buildId = await buildIdOf(request);

  const source = await (await request.get("/sw.js")).text();
  const pages = [...source.matchAll(/\{([^{}]*)\}/g)]
    .map(([, body]) => ({
      url: /'url':'([^']+)'/.exec(body)?.[1],
      revision: /'revision':'([^']+)'/.exec(body)?.[1],
    }))
    .filter((entry) => entry.revision === buildId && entry.url !== undefined)
    .map((entry) => entry.url!);
  expect(pages).toEqual(expect.arrayContaining(TABS.map((tab) => tab.path)));
  expect(pages.length).toBeGreaterThanOrEqual(30);

  const precache = await precacheName(page);
  await expect
    .poll(
      async () =>
        (await cachedPaths(page, precache)).filter((p) => p.endsWith(`__WB_REVISION__=${buildId}`)),
    )
    .toHaveLength(pages.length);

  // Each one is a prerendered page of this very build: the same for every account.
  for (const url of pages) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status(), url).toBe(200);
    // Next sends it twice for a prerendered page ("1, 1").
    expect(response.headers()["x-nextjs-prerender"], url).toMatch(/^1(, 1)*$/);
    expect(response.headers()["x-muni-build"], url).toBe(buildId);
    expect(response.headers()["content-type"], url).toContain("text/html");
  }

  // Off: Serwist would answer a stored page with the preload response, which waits for the network.
  expect(
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then((r) => r.navigationPreload.getState()),
    ),
  ).toMatchObject({ enabled: false });
});
