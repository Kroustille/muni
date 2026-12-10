import { expect, test, type Page } from "@playwright/test";

import {
  addItem,
  locators,
  openList,
  openMagicLink,
  requestMagicLink,
  signIn,
  t,
  uniqueEmail,
} from "./list-helpers";

async function signOut(page: Page): Promise<void> {
  await page.goto("/settings");
  await page.getByRole("button", { name: t("settings.signOut") }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
}

/**
 * Titles of the items stored on this device. Never creates the database: opening a deleted
 * "muni" without a version would make an empty v1 database the app could not upgrade.
 */
async function localTitles(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((entry) => entry.name);
    if (!names.includes("muni")) return [];
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      if (!db.objectStoreNames.contains("items")) return [];
      const rows = await new Promise<{ title: string }[]>((resolve, reject) => {
        const request = db.transaction("items").objectStore("items").getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result as { title: string }[]);
      });
      return rows.map((row) => row.title);
    } finally {
      db.close();
    }
  });
}

/** Titles of the items this account has on the server. */
async function serverTitles(page: Page): Promise<string[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { title: string }[] };
  return items.map((item) => item.title);
}

test("after a sign-out, the next account on the device sees nothing of the previous one", async ({
  page,
}) => {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const secret = `Beurre de A ${Date.now()}`;
  await addItem(page, "shopping", secret);

  await signOut(page);

  // The device kept the app shell only: no account database rows, and the runtime caches
  // hold nothing A fetched (the sign-in page refills a few shell entries on its own).
  expect(await localTitles(page)).toEqual([]);
  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await globalThis.caches.keys()) {
      if (name.includes("-precache-")) continue;
      const cache = await globalThis.caches.open(name);
      for (const request of await cache.keys())
        urls.push(`${name} ${new URL(request.url).pathname}`);
    }
    return urls;
  });
  expect(cached.filter((entry) => /\/api\/|\/lists\/|^apis |^muni-covers /.test(entry))).toEqual(
    [],
  );

  await signIn(page);
  await openList(page, "shopping");
  await expect(locators.listRow(page, secret)).toHaveCount(0);
  expect(await localTitles(page)).not.toContain(secret);
});

test.describe("signing into another account without signing out", () => {
  // page.route must see the sync requests, which a service worker would handle itself.
  test.use({ serviceWorkers: "block" });

  test("wipes the previous account's unsynced edits instead of pushing them", async ({ page }) => {
    await signIn(page);
    // Keep A's edit pending in the outbox: the server never answers a sync.
    await page.route("**/api/sync/**", (route) => route.abort());
    const pending = `Brouillon de A ${Date.now()}`;
    await addItem(page, "shopping", pending);
    expect(await localTitles(page)).toContain(pending);

    const emailB = uniqueEmail();
    const linkB = await requestMagicLink(page, emailB);
    await page.unroute("**/api/sync/**");
    await openMagicLink(page, linkB);
    await expect(page).toHaveURL("/");

    // The open notices the other account, wipes the device and reloads: the app shows only
    // once it is ready for B, on a fresh database.
    await expect(page.getByRole("link", { name: t("nav.settings") })).toBeVisible({
      timeout: 15_000,
    });
    expect(await localTitles(page)).toEqual([]);

    const own = `Lait de B ${Date.now()}`;
    await addItem(page, "shopping", own);
    await openList(page, "shopping");
    await expect(locators.listRow(page, pending)).toHaveCount(0);
    // B's own edit reaches the server; A's never does.
    await expect.poll(() => serverTitles(page), { timeout: 20_000 }).toContain(own);
    expect(await serverTitles(page)).not.toContain(pending);
  });
});
