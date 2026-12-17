import { expect, type APIRequestContext, type Page, type Request } from "@playwright/test";

import { signIn, t } from "./list-helpers";
import type { RequestMatch } from "./slow-network-helpers";

/** 023 US3: helpers for the pages the service worker stores (launch-pages-from-device, pages-perf). */

/** The four bottom-bar tabs and what each one shows. */
export const TABS = [
  { slot: "today", path: "/", shown: (page: Page) => page.getByTestId("today-greeting") },
  {
    slot: "library",
    path: "/library",
    shown: (page: Page) => page.getByRole("heading", { level: 1, name: t("library.title") }),
  },
  {
    slot: "souvenirs",
    path: "/souvenirs",
    shown: (page: Page) => page.getByRole("heading", { level: 1, name: t("memories.title") }),
  },
  {
    slot: "pratiques",
    path: "/pratiques",
    shown: (page: Page) => page.getByRole("heading", { level: 1, name: t("practices.title") }),
  },
] as const;

/** Page traffic: documents and RSC payloads (not build assets, not the API). */
export function pageTraffic(baseURL: string | undefined): RequestMatch {
  const origin = new URL(baseURL ?? "http://localhost:3000").origin;
  return (url) =>
    url.origin === origin &&
    !url.pathname.startsWith("/_next/") &&
    !url.pathname.startsWith("/api/");
}

export type SeenRequest = { path: string; search: string; document: boolean; rsc: boolean };

/** `match` that also lists what it matched: the requests that reached the network. */
export function seenBy(match: RequestMatch): { match: RequestMatch; seen: SeenRequest[] } {
  const seen: SeenRequest[] = [];
  return {
    seen,
    match: (url: URL, request: Request) => {
      if (!match(url, request)) return false;
      const headers = request.headers();
      seen.push({
        path: url.pathname,
        search: url.search,
        // The worker forwards the page's own request: a document asks for HTML, a payload is RSC.
        document: headers["rsc"] !== "1" && (headers["accept"] ?? "").includes("text/html"),
        rsc: headers["rsc"] === "1",
      });
      return true;
    },
  };
}

/** Signs in and waits until the service worker controls the page. */
export async function signInWithWorker(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null)))
    await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  await expect(page.getByTestId("today-greeting")).toBeVisible();
}

/** The server's build id (`x-muni-build`): the revision of the pages its worker stores. */
export async function buildIdOf(request: APIRequestContext): Promise<string> {
  const id = (await request.get("/")).headers()["x-muni-build"];
  expect(id, "the server names its build").toBeTruthy();
  return id!;
}

/** Paths (with their query) stored in the cache `cacheName`. */
export function cachedPaths(page: Page, cacheName: string): Promise<string[]> {
  return page.evaluate(async (name) => {
    if (!(await caches.has(name))) return [];
    const keys = await (await caches.open(name)).keys();
    return keys.map((key) => {
      const url = new URL(key.url);
      return url.pathname + url.search;
    });
  }, cacheName);
}

/** Serwist's precache (the build's chunks, `public/` files and static pages). */
export function precacheName(page: Page): Promise<string> {
  return page.evaluate(
    async () => (await caches.keys()).find((name) => name.includes("-precache-")) ?? "",
  );
}

/** The worker stored the four tabs on install, and their prefetches the first time online. */
export async function waitForStoredTabs(page: Page, buildId: string): Promise<void> {
  const precache = await precacheName(page);
  for (const { path } of TABS) {
    await expect
      .poll(() => cachedPaths(page, precache), { message: `${path} stored on install` })
      .toContain(`${path}?__WB_REVISION__=${buildId}`);
    await expect
      .poll(
        async () =>
          (await cachedPaths(page, `pages-rsc-prefetch-${buildId}`)).some((entry) =>
            entry.startsWith(`${path}?_rsc=`),
          ),
        { message: `${path} prefetch stored`, timeout: 15_000 },
      )
      .toBe(true);
  }
}

/** A device that used the current build online once: signed in, pages and prefetches stored. */
export async function deviceWithCurrentBuild(page: Page, request: APIRequestContext) {
  await signInWithWorker(page);
  const buildId = await buildIdOf(request);
  await page.reload();
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await waitForStoredTabs(page, buildId);
  return buildId;
}

/**
 * Opens `path` online and waits until the router's prefetches of the links in view are done:
 * the worker stored them (every segment), as on a phone that used this build once. Holding
 * requests sooner leaves some unstored, and a tap then waits for them (first launch of a build).
 */
export async function visitOnline(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}
