import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  addItem,
  clearMailFor,
  locators,
  mailpitUrl,
  openList,
  openMagicLink,
  requestMagicLink,
  signIn,
  t,
  uniqueEmail,
} from "./list-helpers";
import {
  holdRequests,
  pathStartsWith,
  recordRequests,
  type RecordedRequest,
} from "./slow-network-helpers";
import { seedLocal, todayFixtures } from "./today-helpers";

/**
 * 023 US1 « Ouverture rapide »: a device that holds the account opens on its own data and checks
 * the session in the background; sync starts only once the check answered or gave up (FR-003).
 * Structural checks only: the timing budget (SC-001) is `launch-perf.spec.ts`, in `perf`.
 */

const baseURL = () => test.info().project.use.baseURL as string;
const sessionPath = () => pathStartsWith(baseURL(), "/api/auth/session");
const apiPath = () => pathStartsWith(baseURL(), "/api/");
const syncPath = () => pathStartsWith(baseURL(), "/api/sync/");

/**
 * Requests under `prefix`. The service worker forwards `/api/` calls (network only): Chromium
 * reports the worker's request then, not the page's, and both end when the server answered.
 */
const matching = (entries: RecordedRequest[], prefix: string) =>
  entries.filter((entry) => entry.path.startsWith(prefix));
/** When the session check got its answer (Infinity while it has none). */
const answeredAt = (entries: RecordedRequest[]) =>
  Math.max(...matching(entries, "/api/auth/session").map((entry) => entry.end ?? Infinity));
const firstSyncAt = (entries: RecordedRequest[]) =>
  Math.min(...matching(entries, "/api/sync/").map((entry) => entry.start));

const inProgress = (page: Page) => page.getByTestId("today-in-progress");
const openingScreen = (page: Page) => page.getByTestId("session-opening");
const settingsLink = (page: Page) => page.getByRole("link", { name: t("nav.settings") });

/**
 * A signed-in account whose Aujourd'hui shows a book being read, from the device; the service
 * worker controls the page, so the next reload is served by it like an installed app's launch.
 */
async function signedInWithLocalData(page: Page): Promise<{ book: string }> {
  await signIn(page);
  const fixtures = todayFixtures();
  await seedLocal(page, { items: fixtures.items, bookQuotes: [fixtures.quote] });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(inProgress(page)).toContainText(fixtures.reading.title);
  // The launch's first sync is over: no request of this page runs into the next measurement.
  await page.waitForLoadState("networkidle");
  return { book: fixtures.reading.title };
}

/** Titles of the items stored on this device (never creates the database). */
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

/** Titles of the items the signed-in account has on the server. */
async function serverTitles(page: Page): Promise<string[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as { items: { title: string }[] };
  return items.map((item) => item.title);
}

/** The sign-in code of the newest mail sent to exactly `email` at or after `since`. */
async function readSignInCode(email: string, since: number): Promise<string> {
  const search = `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const { messages } = (await (await fetch(search)).json()) as {
      messages: { ID: string; Created: string; To: { Address: string }[] }[];
    };
    const mine = messages.find(
      (message) =>
        message.To.some((to) => to.Address.toLowerCase() === email.toLowerCase()) &&
        Date.parse(message.Created) >= since - 2_000,
    );
    if (mine) {
      const { Text } = (await (await fetch(`${mailpitUrl}/api/v1/message/${mine.ID}`)).json()) as {
        Text: string;
      };
      const code = Text.match(/^(\d{3}) (\d{3})\r?$/m);
      if (code) return `${code[1]}${code[2]}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code received for ${email}`);
}

/** Answers the session check with 401 once `answer()` is called. */
async function expiredSessionOnCue(context: BrowserContext): Promise<{ answer(): void }> {
  let answer: () => void = () => {};
  const cue = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await context.route("**/api/auth/session", async (route) => {
    await cue;
    await route
      .fulfill({
        status: 401,
        contentType: "application/json",
        body: '{"error":"unauthenticated"}',
      })
      .catch(() => undefined);
  });
  return { answer };
}

test("US1-1: local data shows while every request waits, and sync starts after the session check", async ({
  page,
  context,
}) => {
  const { book } = await signedInWithLocalData(page);
  const requests = recordRequests(context, apiPath());
  const held = await holdRequests(context, { match: apiPath(), delayMs: 5_000 });

  requests.mark();
  await page.reload();
  await expect(inProgress(page)).toContainText(book);
  // On screen while the session check is still waiting for its answer.
  expect(matching(requests.entries(), "/api/auth/session").length).toBeGreaterThan(0);
  expect(answeredAt(requests.entries())).toBe(Infinity);
  expect(matching(requests.entries(), "/api/sync/")).toEqual([]);

  // FR-003: the first sync request leaves only once the session check answered.
  await expect
    .poll(() => matching(requests.entries(), "/api/sync/").length, { timeout: 15_000 })
    .toBeGreaterThan(0);
  expect(firstSyncAt(requests.entries())).toBeGreaterThanOrEqual(answeredAt(requests.entries()));
  await held.release();
  requests.stop();
});

test("US1-2: a session check that never answers gives up after 10 s, as offline does", async ({
  page,
  context,
}) => {
  test.slow();
  const { book } = await signedInWithLocalData(page);
  const requests = recordRequests(context, apiPath());
  const held = await holdRequests(context, { match: sessionPath(), forever: true });

  requests.mark();
  await page.reload();
  await expect(inProgress(page)).toContainText(book);
  expect(matching(requests.entries(), "/api/sync/")).toEqual([]);

  // Past the time limit the check counts as unreachable: no error, no banner, and the sync
  // scheduler starts as on an offline open (the network itself answers here), while the
  // session request still has no answer.
  await expect
    .poll(() => matching(requests.entries(), "/api/sync/").length, { timeout: 20_000 })
    .toBeGreaterThan(0);
  expect(firstSyncAt(requests.entries())).toBeGreaterThanOrEqual(9_500);
  for (const check of matching(requests.entries(), "/api/auth/session")) {
    expect(check.end === undefined || check.failed).toBe(true);
  }
  await expect(page.getByText(t("session.reauthMessage"))).toHaveCount(0);
  // No error message (Next's route announcer is an empty alert on every page).
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  await expect(inProgress(page)).toContainText(book);
  await held.release();
  requests.stop();
});

test("US1-3: an expired session adds the banner over the page already on screen", async ({
  page,
  context,
}) => {
  const { book } = await signedInWithLocalData(page);
  const session = await expiredSessionOnCue(context);

  await page.reload();
  await expect(inProgress(page)).toContainText(book);
  await expect(page.getByText(t("session.reauthMessage"))).toHaveCount(0);

  session.answer();
  await expect(page.getByText(t("session.reauthMessage"))).toBeVisible();
  await expect(page.getByRole("link", { name: t("session.reauthLink") })).toBeVisible();
  // Still the same page, still usable.
  await expect(inProgress(page)).toContainText(book);
  await settingsLink(page).click();
  await expect(page).toHaveURL(/\/settings/);
});

test("US1-4: right after a code sign-in with another account, the device's data is never shown nor pushed", async ({
  page,
  context,
}) => {
  test.slow();
  const { book } = await signedInWithLocalData(page);
  // A's last edit stays in the outbox: the server never answers a sync.
  const offline = await holdRequests(context, { match: syncPath(), forever: true });
  const pending = `Brouillon de A ${Date.now()}`;
  await addItem(page, "shopping", pending);
  expect(await localTitles(page)).toContain(pending);

  // B signs in on the same device with the code from the mail, as in the installed app.
  const emailB = uniqueEmail();
  await clearMailFor(emailB);
  await page.goto("/sign-in");
  await page.getByLabel(t("signIn.email")).fill(emailB);
  const since = Date.now();
  await page.getByRole("button", { name: t("signIn.sendLink") }).click();
  await expect(page.getByText(t("signIn.linkSent"))).toBeVisible();
  const code = await readSignInCode(emailB, since);
  await offline.release();

  const requests = recordRequests(context, syncPath());
  const check = await holdRequests(context, { match: sessionPath(), forever: true });
  await page.getByLabel(t("signIn.code")).fill(code);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/", { waitUntil: "load" }),
    page.getByRole("button", { name: t("signIn.codeSubmit") }).click(),
  ]);

  // The open waits for the server behind the waiting screen: nothing of A shows, nothing syncs.
  await expect(openingScreen(page)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: t("session.opening") })).toBeAttached();
  await expect(page.getByText(book)).toHaveCount(0);
  await expect(settingsLink(page)).toHaveCount(0);
  expect(requests.entries()).toEqual([]);

  // The server names B: the device is wiped and the app restarts for B, on a fresh database.
  await check.release();
  await expect(settingsLink(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(book)).toHaveCount(0);
  expect(await localTitles(page)).toEqual([]);

  const own = `Lait de B ${Date.now()}`;
  await addItem(page, "shopping", own);
  await openList(page, "shopping");
  await expect(locators.listRow(page, pending)).toHaveCount(0);
  // B's own edit reaches the server; A's never does.
  await expect.poll(() => serverTitles(page), { timeout: 20_000 }).toContain(own);
  expect(await serverTitles(page)).not.toContain(pending);
  requests.stop();
});

test("US1-5: a first sign-in shows the waiting screen, never a blank page", async ({
  page,
  context,
}) => {
  const link = await requestMagicLink(page, uniqueEmail());
  const check = await holdRequests(context, { match: sessionPath(), forever: true });

  await openMagicLink(page, link);
  await expect(page).toHaveURL("/");
  await expect(openingScreen(page)).toBeVisible();
  await expect(openingScreen(page).locator("img")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: t("session.opening") })).toBeAttached();

  await check.release();
  await expect(settingsLink(page)).toBeVisible();
  await expect(openingScreen(page)).toHaveCount(0);
});

test("US1-6: a write made before the session check answers leaves with the first sync", async ({
  page,
  context,
}) => {
  await signedInWithLocalData(page);
  const requests = recordRequests(context, apiPath());
  // Longer than the local-write debounce (2 s): a sync started early would show here.
  const held = await holdRequests(context, { match: sessionPath(), delayMs: 5_000 });

  requests.mark();
  await page.reload();
  const title = `Pain ${Date.now()}`;
  await addItem(page, "shopping", title);
  expect(matching(requests.entries(), "/api/sync/")).toEqual([]);
  expect(answeredAt(requests.entries())).toBe(Infinity);

  await expect.poll(() => serverTitles(page), { timeout: 20_000 }).toContain(title);
  expect(firstSyncAt(requests.entries())).toBeGreaterThanOrEqual(answeredAt(requests.entries()));
  await held.release();
  requests.stop();
});
