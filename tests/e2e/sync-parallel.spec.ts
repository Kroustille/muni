import { expect, test, type Browser, type Page } from "@playwright/test";

import { createProject, pullCodeProjects } from "./code-projects-helpers";
import {
  addItem,
  fillQuickAdd,
  openItem,
  openList,
  openQuickAddType,
  signIn,
  submitQuickAdd,
  t,
} from "./list-helpers";
import {
  holdRequests,
  pathStartsWith,
  recordRequests,
  type RecordedRequest,
  type RequestRecorder,
} from "./slow-network-helpers";

/**
 * 023 US2: the sync groups run at the same time, and a request that never answers gives up after
 * 20 s (D3) without leaving « Synchronisation… » on screen. Structure only: the timings live in
 * `sync-perf.spec.ts` (`@perf`).
 */

// context.route must see every sync request; a service worker would make each one twice.
test.use({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });

const SYNC = "**/api/sync/**";
const GROUPS = 11;
/** 023 D3 and SC-003: one group out of time, the line gone within D3 + 2 s. */
const REQUEST_LIMIT_MS = 20_000;

const statusLine = (page: Page) => page.locator('[data-testid="sync-status"]:visible');

/** `items` for `/api/sync/pull`, else the group's path segment (`quotes`, `code-projects`…). */
function groupOf(entry: RecordedRequest): string {
  const parts = entry.path.split("/").filter(Boolean);
  return parts.length === 3 ? "items" : parts[2]!;
}

const isPull = (entry: RecordedRequest) => entry.method === "GET" && entry.path.endsWith("/pull");
const isPush = (group: string) => (entry: RecordedRequest) =>
  entry.method === "POST" && groupOf(entry) === group;

/** The finished pulls of one run, one per group: the earliest of each. */
function pullsOfOneRun(recorder: RequestRecorder): RecordedRequest[] {
  const byGroup = new Map<string, RecordedRequest>();
  for (const entry of recorder.entries()) {
    if (!isPull(entry) || entry.end === undefined || byGroup.has(groupOf(entry))) continue;
    byGroup.set(groupOf(entry), entry);
  }
  return [...byGroup.values()];
}

/** Rows waiting in the sync outboxes `names` of this device. */
function waiting(page: Page, names: string[]): Promise<Record<string, number>> {
  return page.evaluate(async (stores) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const tx = db.transaction(stores);
      const counts = await Promise.all(
        stores.map(
          (name) =>
            new Promise<[string, number]>((resolve, reject) => {
              const request = tx.objectStore(name).count();
              request.onerror = () => reject(request.error);
              request.onsuccess = () => resolve([name, request.result]);
            }),
        ),
      );
      return Object.fromEntries(counts);
    } finally {
      db.close();
    }
  }, names);
}

/** Signs in a new account and lets its first sync run end. */
async function signedIn(page: Page): Promise<void> {
  await signIn(page);
  await expect(statusLine(page)).toHaveAttribute("data-state", "idle");
  await page.waitForLoadState("networkidle");
}

/**
 * Makes writes while the sync gets no answer, so they wait in their outboxes as offline ones do.
 * Returns once `expected` waits and the runs those writes scheduled (each with its 1 s retry)
 * are over: no sync request for 3 s, and none due from a write (2 s debounce).
 */
async function writeWhileUnanswered(
  page: Page,
  expected: Record<string, number>,
  write: () => Promise<void>,
): Promise<void> {
  let lastSyncRequest = 0;
  const onRequest = (request: { url(): string }) => {
    if (request.url().includes("/api/sync/")) lastSyncRequest = Date.now();
  };
  page.on("request", onRequest);
  await page.route(SYNC, (route) => route.abort());
  await write();
  const wroteAt = Date.now();
  await expect
    .poll(() => waiting(page, Object.keys(expected)), { timeout: 15_000 })
    .toEqual(expected);
  await expect
    .poll(() => Date.now() - Math.max(wroteAt, lastSyncRequest), { timeout: 20_000 })
    .toBeGreaterThan(3_000);
  page.off("request", onRequest);
  await page.unroute(SYNC);
}

/** A book with one quote, both written on this device. */
async function bookWithQuote(page: Page, title: string, quote: string): Promise<void> {
  await openList(page, "books");
  await addItem(page, "book", title);
  await openItem(page, title);
  await page.getByTestId("detail-add-quote").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(t("detail.quotes.text")).fill(quote);
  await sheet.getByRole("button", { name: t("action.add"), exact: true }).click();
  await expect(sheet).toBeHidden();
}

async function secondDevice(browser: Browser, signedInPage: Page): Promise<Page> {
  const other = await browser.newContext({
    storageState: await signedInPage.context().storageState(),
    serviceWorkers: "block",
  });
  return other.newPage();
}

async function serverItemTitles(page: Page): Promise<{ id: string; title: string }[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.status()).toBe(200);
  return ((await response.json()) as { items: { id: string; title: string }[] }).items;
}

test("with 400 ms per request, every group's pull starts before the first one ends", async ({
  page,
  context,
  baseURL,
}) => {
  await signedIn(page);
  const sync = pathStartsWith(baseURL!, "/api/sync/");
  const held = await holdRequests(context, { match: sync, delayMs: 400 });
  const recorder = recordRequests(context, sync);
  try {
    recorder.mark();
    await page.reload();
    await expect.poll(() => pullsOfOneRun(recorder).length, { timeout: 15_000 }).toBe(GROUPS);

    const pulls = pullsOfOneRun(recorder);
    const lastStart = Math.max(...pulls.map((pull) => pull.start));
    const firstEnd = Math.min(...pulls.map((pull) => pull.end!));
    test.info().annotations.push({
      type: "pulls",
      description: `last start ${lastStart} ms, first end ${firstEnd} ms`,
    });
    expect(lastStart).toBeLessThan(firstEnd);
    // Nothing to send: one pull per group, no push.
    expect(recorder.entries().filter((entry) => entry.method === "POST")).toEqual([]);
  } finally {
    recorder.stop();
    await held.release();
  }
});

test("writes waiting in three groups all reach the server in one run, a quote after its book", async ({
  page,
  context,
  baseURL,
  browser,
}) => {
  await signedIn(page);
  const title = `Les Misérables ${Date.now()}`;
  const quote = "Rien n'est plus imminent que l'impossible.";
  const outboxes = { outbox: 1, quoteOutbox: 1, codeProjectOutbox: 1 };
  await writeWhileUnanswered(page, outboxes, async () => {
    await page.goto("/projects");
    await createProject(page, { name: "Carnet parallèle" });
    await bookWithQuote(page, title, quote);
  });

  // Every request takes 400 ms: a quote sent with its book could reach the server first.
  const sync = pathStartsWith(baseURL!, "/api/sync/");
  const held = await holdRequests(context, { match: sync, delayMs: 400 });
  const recorder = recordRequests(context, sync);
  try {
    recorder.mark();
    await page.reload();
    await expect
      .poll(() => waiting(page, Object.keys(outboxes)), { timeout: 20_000 })
      .toEqual({ outbox: 0, quoteOutbox: 0, codeProjectOutbox: 0 });

    const entries = recorder.entries();
    const [itemsPush, quotesPush, projectsPush] = ["items", "quotes", "code-projects"].map(
      (group) => {
        const pushes = entries.filter(isPush(group));
        expect(pushes, `${group} pushed once`).toHaveLength(1);
        return pushes[0]!;
      },
    );
    expect(itemsPush!.end).toBeDefined();
    // The quote leaves once its book is on the server; the project waited for neither.
    expect(quotesPush!.start).toBeGreaterThanOrEqual(itemsPush!.end!);
    expect(projectsPush!.start).toBeLessThan(itemsPush!.end!);
  } finally {
    recorder.stop();
    await held.release();
  }

  // Another device of the account receives the three.
  const other = await secondDevice(browser, page);
  const book = (await serverItemTitles(other)).find((item) => item.title === title);
  expect(book).toBeDefined();
  const quotes = (await (await other.request.get("/api/sync/quotes/pull?limit=500")).json()) as {
    quotes: { text: string; book_item_id: string }[];
  };
  expect(quotes.quotes).toEqual([expect.objectContaining({ text: quote, book_item_id: book!.id })]);
  expect((await pullCodeProjects(other)).projects.map((row) => row.name)).toEqual([
    "Carnet parallèle",
  ]);
  await openList(other, "books");
  await expect(other.getByText(title).first()).toBeVisible({ timeout: 15_000 });
  await other.context().close();
});

test("one group that never answers: the others finish, « Synchronisation… » goes within 22 s, the write arrives once", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await signedIn(page);
  await writeWhileUnanswered(page, { codeProjectOutbox: 1 }, async () => {
    await page.goto("/projects");
    await createProject(page, { name: "Projet en attente" });
  });

  const held = await holdRequests(context, {
    match: pathStartsWith(baseURL!, "/api/sync/code-projects/"),
    forever: true,
  });
  const recorder = recordRequests(context, pathStartsWith(baseURL!, "/api/sync/"));
  try {
    const markedAt = Date.now();
    recorder.mark();
    await page.reload();
    await expect(statusLine(page)).toHaveAttribute("data-state", "syncing", { timeout: 10_000 });
    await expect(statusLine(page)).toHaveText(t("sync.syncing"));
    await expect(statusLine(page)).toHaveAttribute("data-state", "idle", {
      timeout: REQUEST_LIMIT_MS + 10_000,
    });
    const idleAt = Date.now() - markedAt;

    const entries = recorder.entries();
    const pushes = entries.filter(isPush("code-projects"));
    test.info().annotations.push({
      type: "held push",
      description: `started ${pushes[0]?.start} ms, line idle at ${idleAt} ms`,
    });
    // Out of time once, with no retry in this run.
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.failed).toBe(true);
    expect(idleAt - pushes[0]!.start).toBeGreaterThanOrEqual(REQUEST_LIMIT_MS - 1_000);
    expect(idleAt - pushes[0]!.start).toBeLessThanOrEqual(REQUEST_LIMIT_MS + 2_000);
    // Every other group ended long before.
    const others = pullsOfOneRun(recorder).filter((entry) => groupOf(entry) !== "code-projects");
    expect(others).toHaveLength(GROUPS - 1);
    for (const entry of others) expect(entry.end!).toBeLessThan(pushes[0]!.start + 5_000);
    // The project still waits on this device.
    expect(await waiting(page, ["codeProjectOutbox"])).toEqual({ codeProjectOutbox: 1 });
  } finally {
    recorder.stop();
    await held.release();
  }

  // The network answers again: the next run (here, the next open) sends it, exactly once.
  await page.reload();
  await expect
    .poll(() => waiting(page, ["codeProjectOutbox"]), { timeout: 20_000 })
    .toEqual({ codeProjectOutbox: 0 });
  const projects = (await pullCodeProjects(page)).projects.filter(
    (row) => row.name === "Projet en attente",
  );
  expect(projects).toHaveLength(1);
});

test("401 on every group pauses the sync once", async ({ page, context, baseURL }) => {
  await signedIn(page);
  await context.route(SYNC, (route) => route.fulfill({ status: 401 }));
  const recorder = recordRequests(context, pathStartsWith(baseURL!, "/api/sync/"));
  try {
    recorder.mark();
    await page.reload();
    await expect(statusLine(page)).toHaveAttribute("data-state", "paused", { timeout: 15_000 });
    await expect(statusLine(page)).toHaveText(t("sync.paused"));
    await expect.poll(() => pullsOfOneRun(recorder).length).toBe(GROUPS);

    // One request per group, then nothing: the scheduler paused instead of trying again.
    await expect
      .poll(() => Date.now() - Math.max(...recorder.entries().map((entry) => entry.end ?? 0)), {
        timeout: 10_000,
      })
      .toBeGreaterThan(2_000);
    const perGroup = new Map<string, number>();
    for (const entry of recorder.entries()) {
      perGroup.set(groupOf(entry), (perGroup.get(groupOf(entry)) ?? 0) + 1);
    }
    expect(perGroup.size).toBe(GROUPS);
    expect([...perGroup.values()].every((count) => count === 1)).toBe(true);
    await expect(statusLine(page)).toHaveAttribute("data-state", "paused");
  } finally {
    recorder.stop();
    await context.unroute(SYNC);
  }
});

test("sign-out sends every group's writes, then counts only the ones that could not leave", async ({
  page,
}) => {
  await signedIn(page);
  const title = `Pain frais ${Date.now()}`;
  await writeWhileUnanswered(page, { outbox: 1, codeProjectOutbox: 1 }, async () => {
    await page.goto("/projects");
    await createProject(page, { name: "Projet refusé" });
    await page.goto("/settings");
    await openQuickAddType(page, "shopping");
    await fillQuickAdd(page, title);
    await submitQuickAdd(page);
  });

  // The server now takes the items, never the code projects.
  await page.route("**/api/sync/code-projects/**", (route) => route.abort());
  await page.getByRole("button", { name: t("settings.signOut"), exact: true }).click();
  const unsynced = page.getByTestId("sign-out-unsynced-sheet");
  await expect(unsynced).toBeVisible({ timeout: 15_000 });
  await expect(unsynced).toContainText(
    t("settings.signOut.unsynced.body_one").replace("{count}", "1"),
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: t("action.cancel"), exact: true })
    .click();

  expect(await waiting(page, ["outbox", "codeProjectOutbox"])).toEqual({
    outbox: 0,
    codeProjectOutbox: 1,
  });
  expect((await serverItemTitles(page)).map((item) => item.title)).toContain(title);
});
