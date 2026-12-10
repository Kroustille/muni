import { expect, test, type Page, type Request } from "@playwright/test";

import {
  fillQuickAdd,
  openMagicLink,
  openQuickAddType,
  readLocalItem,
  requestMagicLink,
  signIn,
  submitQuickAdd,
  t,
} from "./list-helpers";

// page.route must see the sync requests, which a service worker would handle itself.
test.use({ serviceWorkers: "block" });

const SYNC_ROUTES = "**/api/sync/**";

const signOutButton = (page: Page) =>
  page.getByRole("button", { name: t("settings.signOut"), exact: true });
const unsyncedSheet = (page: Page) => page.getByTestId("sign-out-unsynced-sheet");
const offlineSheet = (page: Page) => page.getByTestId("sign-out-offline-sheet");
const cancelButton = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: t("action.cancel"), exact: true });

/** Signs back into an existing account (the sign-in helper always creates a new one). */
async function signInAgain(page: Page, email: string): Promise<void> {
  const link = await requestMagicLink(page, email);
  await openMagicLink(page, link);
  await expect(page).toHaveURL("/");
}

/** Adds a shopping item from quick-add without leaving the current page (Réglages). */
async function addShoppingItemHere(page: Page, title: string): Promise<void> {
  await openQuickAddType(page, "shopping");
  await fillQuickAdd(page, title);
  await submitQuickAdd(page);
}

/** Rows waiting in the sync outboxes of this device. */
async function pendingWrites(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const outboxes = [...db.objectStoreNames].filter(
        (name) => name === "outbox" || name.endsWith("Outbox"),
      );
      const tx = db.transaction(outboxes);
      const counts = await Promise.all(
        outboxes.map(
          (name) =>
            new Promise<number>((resolve, reject) => {
              const request = tx.objectStore(name).count();
              request.onerror = () => reject(request.error);
              request.onsuccess = () => resolve(request.result);
            }),
        ),
      );
      return counts.reduce((sum, count) => sum + count, 0);
    } finally {
      db.close();
    }
  });
}

/** Resolves once `attempts` pushes of the item sync have failed. */
function failedPushes(page: Page, attempts: number): Promise<void> {
  let failed = 0;
  return new Promise((resolve) => {
    const onFailed = (request: Request) => {
      if (!request.url().includes("/api/sync/push")) return;
      failed += 1;
      if (failed < attempts) return;
      page.off("requestfailed", onFailed);
      resolve();
    };
    page.on("requestfailed", onFailed);
  });
}

/** Titles of the items this account has on the server. */
async function serverTitles(page: Page): Promise<string[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { title: string }[] };
  return items.map((item) => item.title);
}

const unsyncedBody = (count: number): string =>
  t(
    count < 2 ? "settings.signOut.unsynced.body_one" : "settings.signOut.unsynced.body_other",
  ).replace("{count}", String(count));
const offlinePending = (count: number): string =>
  t(
    count < 2 ? "settings.signOut.offline.pending_one" : "settings.signOut.offline.pending_other",
  ).replace("{count}", String(count));

test("an edit the scheduler has not pushed yet reaches the server before the sign-out", async ({
  page,
}) => {
  const email = await signIn(page);
  await page.goto("/settings");
  // The background sync gives up (two failed pushes): the edit is still only on this device,
  // and the scheduler's next run is a minute away.
  await page.route(SYNC_ROUTES, (route) => route.abort());
  const scheduledRunFailed = failedPushes(page, 2);
  const title = `Pain frais ${Date.now()}`;
  await addShoppingItemHere(page, title);
  await scheduledRunFailed;
  await page.unroute(SYNC_ROUTES);
  expect(await pendingWrites(page)).toBe(1);

  await signOutButton(page).click();
  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
  await expect(unsyncedSheet(page)).toHaveCount(0);

  await signInAgain(page, email);
  expect(await serverTitles(page)).toContain(title);
});

test("offline, sign-out explains it needs a connection and keeps the edit; back online it signs out", async ({
  page,
  context,
}) => {
  const email = await signIn(page);
  await page.goto("/settings");
  await expect(signOutButton(page)).toBeVisible();

  await context.setOffline(true);
  const title = `Lait hors ligne ${Date.now()}`;
  await addShoppingItemHere(page, title);
  await expect.poll(() => pendingWrites(page)).toBe(1);

  await signOutButton(page).click();
  await expect(offlineSheet(page)).toBeVisible();
  await expect(offlineSheet(page)).toContainText(t("settings.signOut.offline.body"));
  await expect(offlineSheet(page)).toContainText(offlinePending(1));
  await expect(
    offlineSheet(page).getByRole("button", { name: t("settings.signOut.confirm") }),
  ).toHaveCount(0);
  await expect(cancelButton(page)).toBeFocused();

  await cancelButton(page).click();
  await expect(offlineSheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings/);
  expect(await readLocalItem(page, title)).not.toBeNull();
  expect(await pendingWrites(page)).toBe(1);

  await context.setOffline(false);
  await signOutButton(page).click();
  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
  await expect(unsyncedSheet(page)).toHaveCount(0);

  await signInAgain(page, email);
  expect(await serverTitles(page)).toContain(title);
});

test("when the server does not take the edit, sign-out asks before losing it", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.route(SYNC_ROUTES, (route) => route.abort());
  const title = `Beurre en attente ${Date.now()}`;
  await addShoppingItemHere(page, title);
  await expect.poll(() => pendingWrites(page)).toBe(1);

  await signOutButton(page).click();
  await expect(page.getByRole("button", { name: t("settings.signOut.pending") })).toBeDisabled();
  await expect(unsyncedSheet(page)).toBeVisible({ timeout: 15_000 });
  await expect(unsyncedSheet(page)).toContainText(t("settings.signOut.unsynced.title"));
  await expect(unsyncedSheet(page)).toContainText(unsyncedBody(1));
  await expect(cancelButton(page)).toBeFocused();

  // « Annuler »: still signed in, the edit stays on the device.
  await cancelButton(page).click();
  await expect(unsyncedSheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings/);
  expect(await readLocalItem(page, title)).not.toBeNull();

  // « Se déconnecter quand même »: the person accepted the loss.
  await signOutButton(page).click();
  await expect(unsyncedSheet(page)).toBeVisible({ timeout: 15_000 });
  const confirm = unsyncedSheet(page).getByRole("button", {
    name: t("settings.signOut.confirm"),
  });
  await expect(confirm).toHaveAttribute("data-variant", "danger");
  await confirm.click();
  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
  await expect(page.getByLabel(t("signIn.email"))).toBeVisible();
});
