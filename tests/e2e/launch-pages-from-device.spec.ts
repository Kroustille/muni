import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { isShellUrl, shellUrl } from "../../src/composition/page-shells";
import { listDynamicAppRoutes } from "../../src/composition/static-app-routes";
import { createProject } from "./code-projects-helpers";
import { itemTitle } from "./list-helpers";
import { row } from "./list-row-helpers";
import {
  buildIdOf,
  cachedPaths,
  deviceWithCurrentBuild,
  pageTraffic,
  precacheName,
  seenBy,
  signInWithWorker,
  TABS,
  visitOnline,
} from "./pages-from-device-helpers";
import { holdRequests, pathStartsWith } from "./slow-network-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 023 US3: the pages of the current build open from the device. The worker stores the build's
 * static pages when it installs, and the router's prefetches the first time they come; a page
 * the device has never waits for the network, on 4G as offline. Pages with a dynamic segment:
 * `offline-details.spec.ts`. Timings: `pages-perf.spec.ts`.
 */

test.use({ viewport: { width: 390, height: 844 } });

/** Books on this device only (no outbox): their pages (`/items/[id]`) have a dynamic segment. */
async function seedBooks(page: Page, titles: string[]): Promise<{ id: string; title: string }[]> {
  const books = titles.map((title) => buildItem({ type: "book", title }));
  await seedLocal(page, { items: books });
  return books.map(({ id, title }) => ({ id, title }));
}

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

test("Bibliothèque → Idées shows the device's free ideas while every page and API request is held", async ({
  page,
  context,
  baseURL,
  request,
}) => {
  // 2026-12-17, on 4G right after a deploy: the typed lists were one dynamic page
  // (`/lists/[type]`), so a tap on Idées waited for the network (2 s at best, else until it came).
  await deviceWithCurrentBuild(page, request);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  const projectId = new URL(page.url()).pathname.split("/").pop()!;
  const free = "Une lampe pour le balcon";
  const ofProject = "Export CSV des lectures";
  await seedLocal(page, {
    items: [
      buildItem({ type: "idea", title: free, notes: free }),
      buildItem({ type: "idea", title: ofProject, notes: ofProject, projectId }),
    ],
  });
  // This build used once online, its prefetches stored: the phone before the tap.
  await visitOnline(page, "/library");
  await expect(TABS[1].shown(page)).toBeVisible();

  // 4G that never answers: no page, no session check, no sync.
  const pages = pageTraffic(baseURL);
  const api = pathStartsWith(baseURL!, "/api/");
  const { match, seen } = seenBy((url, req) => pages(url, req) || api(url, req));
  const held = await holdRequests(context, { match, forever: true });
  try {
    const launched = await context.newPage();
    await launched.goto("/library");
    await expect(TABS[1].shown(launched)).toBeVisible();
    await launched.getByTestId("library-entry-ideas").click();
    await expect(row(launched, free)).toBeVisible({ timeout: 8_000 });
    await expect(launched).toHaveURL(/\/lists\/ideas$/);
    // A project's idea lives on its project's page (024 FR-010).
    await expect(row(launched, ofProject)).toHaveCount(0);
    expect(seen.filter((r) => r.document)).toEqual([]);
    await launched.close();
  } finally {
    await held.release();
  }
});

test("a query on a stored page still asks the network: 2 s at most with a copy, else until it answers", async ({
  page,
  context,
  baseURL,
}) => {
  await signInWithWorker(page);
  const [never] = await seedBooks(page, ["Le Mage du Kremlin"]);

  // Opened once online: the worker keeps a copy of this build.
  const visited = "/souvenirs?from=visited";
  await page.goto(visited);
  await expect(TABS[2].shown(page)).toBeVisible();
  await page.waitForFunction(async () => (await caches.match(location.href)) !== undefined);

  const { match, seen } = seenBy(pageTraffic(baseURL));
  const held = await holdRequests(context, { match, forever: true });
  try {
    // Asked of the network first, then answered from the copy while the network never answers.
    await page.goto(visited);
    await expect(TABS[2].shown(page)).toBeVisible();
    expect(seen.filter((r) => r.document).map((r) => r.path + r.search)).toEqual([visited]);
  } finally {
    await held.release();
  }

  // Never opened so: it waits for the network (as before 023), shown only once it answers.
  const holdMs = 4_000;
  const slow = seenBy(pageTraffic(baseURL));
  const delayed = await holdRequests(context, { match: slow.match, delayMs: holdMs });
  try {
    const started = Date.now();
    // A stored page has no query, but for the Fil de vie's period (027, below): any other query
    // is another page, asked of the network, beside a period too.
    await page.goto("/?from=e2e", { timeout: 15_000 });
    await expect(page.getByTestId("today-greeting")).toBeVisible();
    expect(Date.now() - started).toBeGreaterThanOrEqual(holdMs);
    await page.goto("/souvenirs?month=2026-03&from=e2e", { timeout: 15_000 });
    await expect(TABS[2].shown(page)).toBeVisible();
    // A detail page never opened asks nothing, with a query or not: its route's shell (2026-12-23).
    await page.goto(`/items/${never.id}?from=e2e`);
    await expect(itemTitle(page)).toHaveText(never.title);
    expect(slow.seen.filter((r) => r.document).map((r) => r.path + r.search)).toEqual([
      "/?from=e2e",
      "/souvenirs?month=2026-03&from=e2e",
    ]);
  } finally {
    await delayed.release();
  }
});

test("offline, a cold launch and the four tabs open from the device", async ({ page, context }) => {
  await signInWithWorker(page);
  const [book] = await seedBooks(page, ["Veiller sur elle"]);

  await context.setOffline(true);
  try {
    const launched = await context.newPage();
    await launched.goto("/");
    await expect(TABS[0].shown(launched)).toBeVisible();
    for (const tab of TABS.slice(1)) {
      await launched.getByTestId(`nav-slot-${tab.slot}`).click();
      await expect(tab.shown(launched)).toBeVisible();
    }
    // Each tab opened in full, even one never opened so, and a book's page.
    for (const tab of TABS) {
      await launched.goto(tab.path);
      await expect(tab.shown(launched)).toBeVisible();
    }
    await launched.goto(`/items/${book.id}`);
    await expect(itemTitle(launched)).toHaveText(book.title);
    await launched.close();
  } finally {
    await context.setOffline(false);
  }
});

test("offline, `?edit=1` opens an item's page, opened before or not (028)", async ({
  page,
  context,
}) => {
  await signInWithWorker(page);
  const [read, edited] = await seedBooks(page, ["Veiller sur elle", "Dune"]);
  await page.goto(`/items/${read.id}`);
  await expect(itemTitle(page)).toHaveText(read.title);

  await context.setOffline(true);
  try {
    const launched = await context.newPage();
    for (const { id, title } of [read, edited]) {
      for (const path of [`/items/${id}?edit=1`, `/items/${id}`]) {
        const response = await launched.goto(path);
        expect(response?.status(), path).toBe(200);
        expect(response?.fromServiceWorker(), path).toBe(true);
        await expect(launched.getByText(title).first(), path).toBeVisible();
      }
    }
    await launched.close();
  } finally {
    await context.setOffline(false);
  }
});

test("a link with a period opens from the device, never visited: page requests held, then offline (027)", async ({
  page,
  context,
  baseURL,
}) => {
  await signInWithWorker(page);
  const links = [
    "/souvenirs?month=2026-03",
    "/souvenirs?period=month&date=2026-11-30",
    "/recap?period=year",
    "/recap?period=month&date=2026-11-15",
  ];
  const openAll = async () => {
    const launched = await context.newPage();
    for (const link of links) {
      const response = await launched.goto(link);
      expect(response?.status(), link).toBe(200);
      expect(response?.fromServiceWorker(), link).toBe(true);
      // The old recap link goes on to the Fil de vie: opening the next one before would cut it short.
      await expect(launched, link).toHaveURL(/\/souvenirs\?/);
      await expect(launched.getByRole("heading", { level: 1 }), link).toBeVisible();
    }
    // The page still reads its own query.
    await launched.goto(links[0]);
    await expect(TABS[2].shown(launched)).toBeVisible();
    expect(new URL(launched.url()).search).toBe("?month=2026-03");
    await launched.close();
  };

  const { match, seen } = seenBy(pageTraffic(baseURL));
  const held = await holdRequests(context, { match, forever: true });
  try {
    await openAll();
    expect(seen.filter((r) => r.document)).toEqual([]);
  } finally {
    await held.release();
  }

  await context.setOffline(true);
  try {
    await openAll();
  } finally {
    await context.setOffline(false);
  }
});

test("the worker stores every static page of its build and one shell per dynamic route, and no navigation preload", async ({
  page,
  request,
}) => {
  await signInWithWorker(page);
  const buildId = await buildIdOf(request);

  const source = await (await request.get("/sw.js")).text();
  const entries = [...source.matchAll(/\{([^{}]*)\}/g)]
    .map(([, body]) => ({
      url: /'url':'([^']+)'/.exec(body)?.[1],
      revision: /'revision':'([^']+)'/.exec(body)?.[1],
    }))
    .filter((entry) => entry.revision === buildId && entry.url !== undefined)
    .map((entry) => entry.url!);
  const pages = entries.filter((url) => !isShellUrl(url));
  const shells = listDynamicAppRoutes(join(process.cwd(), "src/app")).map(shellUrl);
  expect(entries.filter(isShellUrl).sort()).toEqual(shells.sort());
  expect(pages).toEqual(expect.arrayContaining(TABS.map((tab) => tab.path)));
  expect(pages.length).toBeGreaterThanOrEqual(30);

  const precache = await precacheName(page);
  await expect
    .poll(async () =>
      (await cachedPaths(page, precache)).filter((p) => p.endsWith(`__WB_REVISION__=${buildId}`)),
    )
    .toHaveLength(entries.length);

  // Each static one is a prerendered page of this very build: the same for every account.
  for (const url of pages) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status(), url).toBe(200);
    // Next sends it twice for a prerendered page ("1, 1").
    expect(response.headers()["x-nextjs-prerender"], url).toMatch(/^1(, 1)*$/);
    expect(response.headers()["x-muni-build"], url).toBe(buildId);
    expect(response.headers()["content-type"], url).toContain("text/html");
  }
  // A shell is rendered when asked, without an account (`request` has no session of `page`'s).
  for (const url of shells) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect(response.status(), url).toBe(200);
    expect(response.headers()["x-muni-build"], url).toBe(buildId);
    const stored = await page.evaluate(
      async ({ name, key }) => (await (await caches.open(name)).match(key))?.text(),
      { name: precache, key: `${url}?__WB_REVISION__=${buildId}` },
    );
    expect(stored === (await response.text()), `${url}: the same signed in or not`).toBe(true);
  }

  // Off: Serwist would answer a stored page with the preload response, which waits for the network.
  expect(
    await page.evaluate(() =>
      navigator.serviceWorker.ready.then((r) => r.navigationPreload.getState()),
    ),
  ).toMatchObject({ enabled: false });
});
