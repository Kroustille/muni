import { expect, test, type Page } from "@playwright/test";

import { coverPathFor } from "../../src/application/covers/cover-path";
import { signIn, t } from "./list-helpers";

/**
 * 016 US5 covers, server side (contracts/covers-api.md). The server runs with
 * COVER_FETCHER=fixture: every key has a PNG cover except FIXTURE_NO_COVER
 * (src/adapters/cover-fixture/fixture-cover-fetchers.ts), so no upstream is contacted.
 * Rows, quick-add results and the detail hero are wired to `coverPathFor` separately.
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
    // Back online, Serwist reloads the page (`reloadOnOnline`): let that reload finish, or it
    // interrupts the next navigation.
    const reloaded = page.waitForEvent("load", { timeout: 10_000 }).catch(() => undefined);
    await context.setOffline(false);
    await reloaded;
  }

  await page.goto("/settings");
  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await page.evaluate(() => caches.has("muni-covers"))).toBe(false);

  expect(foreign).toEqual([]);
});
