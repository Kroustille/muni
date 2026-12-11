import { expect, type Page } from "@playwright/test";

import { t } from "./list-helpers";
import { openListTab, seedItems } from "./list-row-helpers";

/** 018 share-link e2e helpers: synced seeding, the share sheet, and what a device keeps. */

type SeedItem = Parameters<typeof seedItems>[1][number];

/** Rows waiting in the items outbox of the device store. */
export async function outboxCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const count = db.transaction("outbox").objectStore("outbox").count();
          count.onsuccess = () => {
            resolve(count.result);
            db.close();
          };
          count.onerror = () => reject(count.error);
        };
      }),
  );
}

/** Waits until every local item write reached the server. */
export async function waitForPush(page: Page): Promise<void> {
  await expect.poll(() => outboxCount(page), { timeout: 30_000 }).toBe(0);
}

/**
 * Seeds items on this device and queues them for sync, then reloads so the app pushes them:
 * the public page reads the server, not the device.
 */
export async function seedSyncedItems(page: Page, items: SeedItem[]): Promise<void> {
  await seedItems(page, items);
  await page.evaluate(
    (titles) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(["items", "outbox"], "readwrite");
          const all = tx.objectStore("items").getAll();
          all.onsuccess = () => {
            for (const item of all.result as { id: string; title: string }[]) {
              if (titles.includes(item.title)) tx.objectStore("outbox").put({ id: item.id });
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    items.map((item) => item.title),
  );
  await page.reload();
  await waitForPush(page);
}

export async function openWishlistTab(page: Page): Promise<void> {
  await page.goto("/lists/books");
  await expect(page.getByRole("heading", { level: 1, name: t("list.books") })).toBeVisible();
  await openListTab(page, "not_owned");
  await expect(page.getByTestId("wishlist-share-card")).toBeVisible();
}

export const shareSheet = (page: Page) => page.getByTestId("wishlist-share-sheet");

export async function openShareSheet(page: Page): Promise<void> {
  await page.getByTestId("wishlist-share-open").click();
  await expect(shareSheet(page)).toBeVisible();
  await expect(shareSheet(page).getByTestId("wishlist-share-loading")).toHaveCount(0, {
    timeout: 10_000,
  });
}

export async function closeShareSheet(page: Page): Promise<void> {
  await shareSheet(page)
    .getByRole("button", { name: t("action.close") })
    .first()
    .click();
  await expect(shareSheet(page)).toHaveCount(0);
}

/** The link shown in the sheet (active state). */
export async function sheetUrl(page: Page): Promise<string> {
  const field = shareSheet(page).getByTestId("wishlist-share-url");
  await expect(field).toHaveValue(/\/envies\/[A-Za-z0-9_-]{43}$/);
  return field.inputValue();
}

/** Creates (or regenerates) the link through the owner API, from the signed-in page. */
export async function createLinkViaApi(page: Page, displayName = "Mes envies"): Promise<string> {
  const answer = await page.evaluate(async (name) => {
    const response = await fetch("/api/wishlist-share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: name }),
    });
    return {
      status: response.status,
      body: (await response.json()) as { share?: { url?: string } },
    };
  }, displayName);
  expect(answer.status).toBe(201);
  const url = answer.body.share?.url;
  expect(url).toMatch(/\/envies\/[A-Za-z0-9_-]{43}$/);
  return url as string;
}

export const tokenOf = (url: string): string => url.split("/envies/")[1];

/**
 * Everything this origin keeps on the device, as one string: every IndexedDB database and store,
 * localStorage, sessionStorage and the Cache Storage URLs (SC-009: the token appears 0 times).
 */
export async function deviceDump(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const parts: string[] = [];
    const databases = await indexedDB.databases();
    for (const { name } of databases) {
      if (name === undefined) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      for (const store of [...db.objectStoreNames]) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const all = db.transaction(store).objectStore(store).getAll();
          all.onsuccess = () => resolve(all.result);
          all.onerror = () => reject(all.error);
        });
        parts.push(`${name}/${store}:${JSON.stringify(rows)}`);
      }
      db.close();
    }
    parts.push(`localStorage:${JSON.stringify({ ...localStorage })}`);
    parts.push(`sessionStorage:${JSON.stringify({ ...sessionStorage })}`);
    if (typeof caches !== "undefined") {
      for (const cacheName of await caches.keys()) {
        const cache = await caches.open(cacheName);
        const urls = (await cache.keys()).map((request) => request.url);
        parts.push(`cache ${cacheName}:${JSON.stringify(urls)}`);
      }
    }
    return parts.join("\n");
  });
}

export const occurrences = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;
