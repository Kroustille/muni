import { expect, test, type Locator, type Page } from "@playwright/test";

import { coverPathFor } from "../../src/application/covers/cover-path";
import {
  addItem,
  closeQuickAdd,
  fillQuickAdd,
  openItem,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  signIn,
  t,
} from "./list-helpers";

/**
 * 016 US5 covers, server side (contracts/covers-api.md). The server runs with
 * COVER_FETCHER=fixture: every key has a PNG cover except FIXTURE_NO_COVER
 * (src/adapters/cover-fixture/fixture-cover-fetchers.ts), so no upstream is contacted.
 * The last describe checks the real UI: a catalog book's row and page, a recipe's placeholder.
 */

const BOOK = coverPathFor({ type: "book", isbn: "9782070612758", workId: "OL45804W" });
const POSTER = coverPathFor({ coverKey: "qid:Q132689" }, "m");
const NO_COVER = coverPathFor({ type: "book", isbn: "9780000000002" });

/** SC-007: every request the page makes goes to the app's own origin. */
function recordForeignRequests(page: Page, origin: string): string[] {
  const foreign: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^(data|blob):/.test(url)) return;
    if (new URL(url).origin !== origin) foreign.push(url);
  });
  return foreign;
}

async function swControlled(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
    await page.reload();
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

test("cover routes need a session and validated keys", async ({ page, playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  const unauthenticated = await anonymous.get(BOOK ?? "");
  expect(unauthenticated.status()).toBe(401);
  await anonymous.dispose();

  await signIn(page);
  const invalid = await page.request.get("/api/covers/book?url=https://example.com/a.jpg");
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toEqual({ error: "invalid_key" });

  const cover = await page.request.get(BOOK ?? "");
  expect(cover.status()).toBe(200);
  expect(cover.headers()["content-type"]).toBe("image/png");
  expect(cover.headers()["x-content-type-options"]).toBe("nosniff");
  const etag = cover.headers()["etag"];
  expect(etag).toMatch(/^"[0-9a-f]{64}"$/);

  const revalidated = await page.request.get(BOOK ?? "", { headers: { "If-None-Match": etag } });
  expect(revalidated.status()).toBe(304);

  const poster = await page.request.get(POSTER ?? "");
  expect(poster.status()).toBe(200);

  const missing = await page.request.get(NO_COVER ?? "");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ error: "no_cover" });
});

test("a cover seen once shows offline from the service-worker cache, cleared on sign-out", async ({
  page,
  context,
  baseURL,
}) => {
  const foreign = recordForeignRequests(page, new URL(baseURL ?? "http://localhost:3000").origin);
  await signIn(page);
  await swControlled(page);

  const showCover = (src: string) =>
    page.evaluate(
      (url) =>
        new Promise<{ loaded: boolean; width: number }>((resolve) => {
          const img = document.createElement("img");
          img.onload = () => resolve({ loaded: true, width: img.naturalWidth });
          img.onerror = () => resolve({ loaded: false, width: 0 });
          img.src = url;
          document.body.append(img);
        }),
      src,
    );

  expect(await showCover(BOOK ?? "")).toEqual({ loaded: true, width: 60 });
  await expect
    .poll(() =>
      page.evaluate((url) => caches.match(url).then((hit) => hit?.status ?? 0), BOOK ?? ""),
    )
    .toBe(200);
  // 404s are never cached: the placeholder stays and the next visit asks again.
  expect(await showCover(NO_COVER ?? "")).toEqual({ loaded: false, width: 0 });
  expect(
    await page.evaluate(
      (url) => caches.match(url).then((hit) => hit === undefined),
      NO_COVER ?? "",
    ),
  ).toBe(true);

  await page.reload(); // online once more, so the shell itself is cached for the offline reload
  await context.setOffline(true);
  try {
    await page.reload();
    const started = Date.now();
    expect(await showCover(BOOK ?? "")).toEqual({ loaded: true, width: 60 });
    expect(Date.now() - started).toBeLessThan(300); // SC-009: a seen cover renders offline < 300 ms
    expect(await showCover(POSTER ?? "")).toEqual({ loaded: false, width: 0 });
  } finally {
    await context.setOffline(false);
  }

  await page.goto("/settings");
  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await page.evaluate(() => caches.has("muni-covers"))).toBe(false);

  expect(foreign).toEqual([]);
});

/** The cover box around `img` (or the placeholder alone) and the row or hero around it. */
async function coverLayout(cover: Locator, around: Locator) {
  return {
    cover: await cover.boundingBox(),
    around: await around.boundingBox(),
  };
}

/** Waits until the cover image has decoded and faded in. */
async function expectCoverShown(cover: Locator): Promise<void> {
  const img = cover.locator("img");
  await expect(img).toHaveCount(1);
  await expect
    .poll(() => img.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
    .toBe(60);
  await expect(img).toHaveCSS("opacity", "1");
}

test.describe("covers in the app", () => {
  // Serwist routes /api/* through the service worker, which bypasses page.route mocks.
  test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

  test("a catalog book shows its cover in its row and on its page, without moving the layout", async ({
    page,
  }) => {
    const hit = {
      isbn: "9782070612758",
      title: "Le Petit Prince",
      author: "Antoine de Saint-Exupéry",
    };
    await page.route("**/api/books/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [hit] }),
      }),
    );
    await page.route("**/api/books/lookup*", (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: '{"error":"not_found"}',
      }),
    );
    // Slow covers, so the placeholder is measured before the image arrives.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/covers/**", async (route) => {
      await held;
      await route.continue();
    });

    await signIn(page);
    await page.goto("/lists/books");
    await openQuickAdd(page, "book");
    await fillQuickAdd(page, "petit prince");
    const result = quickAdd.catalogRows(page, "book").first();
    await quickAddAddButton(result).click();
    await expect(result).toHaveAttribute("data-state", "added");
    await closeQuickAdd(page);

    // The row: placeholder first (title on the domain colour), then the cover over it, same box.
    const row = page.locator("[data-item-id]").filter({ hasText: hit.title });
    const rowCover = row
      .locator("span[aria-hidden]")
      .filter({ has: page.locator("img") })
      .first();
    await expect(rowCover).toContainText(hit.title);
    const before = await coverLayout(rowCover, row);
    expect(before.cover).toMatchObject({ width: 34, height: 51 });
    release();
    await expectCoverShown(rowCover);
    expect(await coverLayout(rowCover, row)).toEqual(before);

    // The page: the same cover, large (92×138), in the hero.
    await openItem(page, hit.title);
    const hero = page
      .locator("span[aria-hidden]")
      .filter({ has: page.locator("img") })
      .first();
    await expectCoverShown(hero);
    expect(await hero.boundingBox()).toMatchObject({ width: 92, height: 138 });
  });

  test("a recipe keeps its placeholder and never asks for a cover", async ({ page }) => {
    const covers: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/covers/")) covers.push(request.url());
    });
    await signIn(page);
    const title = `Tarte tatin ${Date.now()}`;
    await page.goto("/lists/recipes");
    await addItem(page, "recipe", title);

    const row = page.locator("[data-item-id]").filter({ hasText: title });
    await expect(row.locator("img")).toHaveCount(0);
    await expect(row.locator("span[aria-hidden]").filter({ hasText: title }).first()).toBeVisible();
    await openItem(page, title);
    await expect(page.getByTestId("detail-title")).toHaveText(title);
    await expect(page.locator("main img")).toHaveCount(0);
    expect(covers).toEqual([]);
  });
});
