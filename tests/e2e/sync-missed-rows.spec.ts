import { expect, test, type Page } from "@playwright/test";

import { addItem, locators, openList, signIn } from "./list-helpers";

/**
 * A device that missed a row through the pull cursor race (fixed on the server on 2026-12-22)
 * receives it with the first sync of the build that repairs it. The race itself cannot be played
 * from a browser: the test puts the device in the state it left, a stored cursor past the row.
 */

// page.route must see every sync request.
test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

const SYNC = "**/api/sync/**";
const statusLine = (page: Page) => page.locator('[data-testid="sync-status"]:visible');

async function writeMeta(page: Page, values: Record<string, string | null>): Promise<void> {
  await page.evaluate(async (entries) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("meta", "readwrite");
      for (const [key, value] of Object.entries(entries)) {
        if (value === null) tx.objectStore("meta").delete(key);
        else tx.objectStore("meta").put(value, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, values);
}

/** Opens the list and waits for the sync run of that opening to end. */
async function openAfterSync(page: Page): Promise<void> {
  const pulled = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/sync/pull" && response.ok(),
  );
  await openList(page, "books");
  await pulled;
  await expect(statusLine(page)).toHaveAttribute("data-state", "idle");
}

test("a row the first device missed arrives after the update, and its unsent book leaves", async ({
  page: first,
  browser,
}) => {
  await signIn(first);
  await openAfterSync(first);
  const other = await browser.newContext({
    storageState: await first.context().storageState(),
    serviceWorkers: "block",
  });
  const second = await other.newPage();

  // The first device hears nothing while the second one adds a book, and keeps one to send.
  await first.route(SYNC, (route) => route.abort());
  await openList(second, "books");
  await addItem(second, "book", "Bel-Ami");
  let cursor = "";
  await expect
    .poll(async () => {
      const answer = await second.request.get("/api/sync/pull?limit=500");
      const page = (await answer.json()) as { items: { title: string }[]; cursor: string };
      cursor = page.cursor;
      return page.items.map((item) => item.title);
    })
    .toEqual(["Bel-Ami"]);
  await addItem(first, "book", "1984");

  // What the race left: a cursor past « Bel-Ami ». Without the repair, no sync ever brings it.
  // Away from the app first: a sync already on its way would bring it with the old cursor.
  await first.goto("/robots.txt");
  await writeMeta(first, { pullCursor: cursor, missedRowsRepair: "done" });
  await first.unroute(SYNC);
  await openAfterSync(first);
  await expect(locators.listRow(first, "1984")).toBeVisible();
  await expect(locators.listRow(first, "Bel-Ami")).toHaveCount(0);

  // A second book waits to be sent when the update comes.
  await first.route(SYNC, (route) => route.abort());
  await addItem(first, "book", "Dune");
  await writeMeta(first, { missedRowsRepair: null });
  await first.unroute(SYNC);

  await openAfterSync(first);
  for (const title of ["Bel-Ami", "1984", "Dune"]) {
    await expect(locators.listRow(first, title)).toBeVisible();
  }

  await openAfterSync(second);
  for (const title of ["Bel-Ami", "1984", "Dune"]) {
    await expect(locators.listRow(second, title)).toBeVisible();
  }
  await other.close();
});
