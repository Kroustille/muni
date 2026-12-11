import { expect, test, type APIResponse, type Page } from "@playwright/test";

import { signIn } from "./list-helpers";
import { createLinkViaApi, outboxCount, seedSyncedItems, tokenOf } from "./wishlist-share-helpers";

/**
 * 018 share link, what must never leak (contracts/wishlist-share-api.md § Public page): the
 * headers of every answer (SC-002), the page's requests (SC-004), its DOM, the owner's Cache
 * Storage (SC-007), and one uniform 404 for every token that does not open a list.
 */

const BOOKS = [
  {
    type: "book" as const,
    title: "Veiller sur elle",
    author: "Jean-Baptiste Andrea",
    status: "to_read",
    notOwned: true,
    isbn: "9782378803759",
  },
  {
    type: "book" as const,
    title: "Le Mage du Kremlin",
    status: "to_read",
    notOwned: true,
  },
];

async function ownerWithLink(page: Page): Promise<string> {
  await signIn(page);
  await seedSyncedItems(page, BOOKS);
  return createLinkViaApi(page, "Les envies de Sam");
}

function expectShareHeaders(response: APIResponse, kind: "page" | "image"): void {
  const headers = response.headers();
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-robots-tag"]).toContain("noindex");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  const csp = headers["content-security-policy"];
  expect(csp).toContain("default-src 'none'");
  expect(csp).not.toContain("script-src");
  expect(csp).not.toContain("unsafe-inline");
  if (kind === "page") {
    expect(csp).toMatch(/style-src 'sha256-[A-Za-z0-9+/]+=*'/);
    expect(csp).toContain("img-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'none'");
  }
  expect(headers["set-cookie"]).toBeUndefined();
}

test("every answer carries the share headers, and every token that opens nothing gets the same 404", async ({
  page,
  playwright,
  baseURL,
}) => {
  const url = await ownerWithLink(page);
  const path = new URL(url).pathname;
  const visitor = await playwright.request.newContext({ baseURL });

  const ok = await visitor.get(path);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toBe("text/html; charset=utf-8");
  expectShareHeaders(ok, "page");

  // The book with an ISBN has a cover, served under the same token.
  const html = await ok.text();
  const src = /<img src="([^"]+)"/.exec(html)?.[1]?.replaceAll("&amp;", "&");
  expect(src).toMatch(new RegExp(`^/envies/${tokenOf(url)}/cover\\?isbn=9782378803759`));
  const image = await visitor.get(src ?? "");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  expectShareHeaders(image, "image");

  // Unknown, malformed, and stopped: one body, byte for byte.
  const unknown = await visitor.get(`/envies/${"A".repeat(43)}`);
  const malformed = await visitor.get("/envies/pas-un-jeton");
  const unknownCover = await visitor.get(
    `/envies/${"A".repeat(43)}/cover?isbn=9782378803759&size=s`,
  );
  await page.evaluate(() => fetch("/api/wishlist-share", { method: "DELETE" }));
  const stopped = await visitor.get(path);
  const stoppedCover = await visitor.get(src ?? "");
  const notFound = [unknown, malformed, stopped];
  const body = await unknown.body();
  for (const response of notFound) {
    expect(response.status()).toBe(404);
    expectShareHeaders(response, "page");
    expect((await response.body()).equals(body)).toBe(true);
  }
  for (const response of [unknownCover, stoppedCover]) {
    expect(response.status()).toBe(404);
    expectShareHeaders(response, "image");
  }
  expect((await unknownCover.body()).equals(await stoppedCover.body())).toBe(true);

  // Only GET and HEAD.
  const posted = await visitor.post(path);
  expect(posted.status()).toBe(405);
  expectShareHeaders(posted, "page");
  await visitor.dispose();
});

test("the public page asks only its own origin, sends no Referer, holds no script, form, link or anchor", async ({
  page,
  browser,
  baseURL,
}) => {
  const url = await ownerWithLink(page);
  const token = tokenOf(url);
  const origin = new URL(baseURL ?? url).origin;

  // A fresh browser that may install service workers: the page registers none.
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const visitor = await context.newPage();
  const requests: { url: string; referer: string | undefined }[] = [];
  visitor.on("request", (request) => {
    void request.allHeaders().then((headers) => {
      requests.push({ url: request.url(), referer: headers["referer"] });
    });
  });
  await visitor.goto(new URL(url).pathname);
  await visitor.waitForLoadState("networkidle");
  await expect(visitor.locator("main li")).toHaveCount(2);
  await expect
    .poll(() =>
      visitor
        .locator("img")
        .evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete)),
    )
    .toBe(true);

  expect(requests.length).toBeGreaterThanOrEqual(2);
  for (const request of requests) {
    expect(new URL(request.url).origin, request.url).toBe(origin);
    if (request.url.includes(token)) {
      const { pathname } = new URL(request.url);
      expect([`/envies/${token}`, `/envies/${token}/cover`], request.url).toContain(pathname);
    }
  }
  for (const request of requests.filter((entry) => entry.url.includes("/cover?"))) {
    expect(request.referer, request.url).toBeUndefined();
  }

  const counts = await visitor.evaluate(() => ({
    script: document.querySelectorAll("script").length,
    form: document.querySelectorAll("form").length,
    anchors: document.querySelectorAll("a[href]").length,
    link: document.querySelectorAll("link").length,
    iframe: document.querySelectorAll("iframe").length,
  }));
  expect(counts).toEqual({ script: 0, form: 0, anchors: 0, link: 0, iframe: 0 });
  expect(await visitor.evaluate(() => navigator.serviceWorker.getRegistrations())).toHaveLength(0);
  await context.close();
});

test("the owner's service worker keeps no share URL in Cache Storage", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  const url = await ownerWithLink(page);

  // The app's worker controls this browser.
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
    await page.reload();
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
  expect(await outboxCount(page)).toBe(0);

  await page.goto(new URL(url).pathname);
  await expect(page.locator("main li")).toHaveCount(2);
  await expect
    .poll(() =>
      page
        .locator("img")
        .evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete)),
    )
    .toBe(true);

  // Back in the app (the page itself runs nothing): no cache holds a share URL.
  await page.goto("/");
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      urls.push(...(await cache.keys()).map((request) => request.url));
    }
    return urls;
  });
  expect(cached.length).toBeGreaterThan(0);
  // The precache holds the build's own chunks (route code, no token); no answer of a share URL.
  const token = tokenOf(url);
  const shareUrls = cached.filter((entry) => {
    const { pathname } = new URL(entry);
    return (
      pathname.startsWith("/envies/") ||
      pathname.startsWith("/api/wishlist-share") ||
      entry.includes(token)
    );
  });
  expect(shareUrls).toEqual([]);
  await context.close();
});
