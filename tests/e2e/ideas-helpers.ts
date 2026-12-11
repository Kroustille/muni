import type { Browser, Page } from "@playwright/test";

import { signIn } from "./list-helpers";

/** 021 Idées e2e helpers. */

export const PHONE = { width: 390, height: 844 } as const;
export const SYNC_WITHIN_MS = 20_000;

/** Signs in and waits for the service worker, so offline reloads find the cached pages. */
export async function signInReady(page: Page): Promise<string> {
  const email = await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  return email;
}

/** A second device signed in to the same account (same session cookie, empty local data). */
export async function openSecondDevice(browser: Browser, signedIn: Page): Promise<Page> {
  const context = await browser.newContext({
    storageState: await signedIn.context().storageState(),
    viewport: PHONE,
    isMobile: true,
    hasTouch: true,
  });
  return context.newPage();
}

export type LocalIdea = {
  id: string;
  title: string;
  notes: string | null;
  status: string | null;
  resurfacedOn: string | null;
  snoozedUntil: string | null;
  createdAt: string;
  deletedAt: string | null;
};

/** Every live idea of the local store (IndexedDB), oldest first. */
export async function readLocalIdeas(page: Page): Promise<LocalIdea[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction("items").objectStore("items").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
    });
    db.close();
    return rows
      .filter((row) => row.type === "idea" && row.deletedAt === null)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map((row) => ({
        id: String(row.id),
        title: String(row.title),
        notes: (row.notes as string | null) ?? null,
        status: (row.status as string | null) ?? null,
        resurfacedOn: (row.resurfacedOn as string | null) ?? null,
        snoozedUntil: (row.snoozedUntil as string | null) ?? null,
        createdAt: String(row.createdAt),
        deletedAt: null,
      }));
  });
}

/** The measures a performance mark pair recorded on the page (021 FR-010). */
export async function measureCount(page: Page, name: string): Promise<number> {
  return page.evaluate((measure) => performance.getEntriesByName(measure).length, name);
}
