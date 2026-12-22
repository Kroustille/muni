import { expect, test, type Locator, type Page } from "@playwright/test";

import { formatWeekdayDateFr } from "../../src/i18n/format";
import { readLocalItem, signIn, t } from "./list-helpers";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/**
 * 026 US1 on Aujourd'hui: « J'ai lu aujourd'hui » in one tap on a book's tile (scenarios 1, 2, 3
 * and 6) and the order of the tiles (FR-010). Everything happens offline.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const ROSE = "Le Nom de la rose";
const DUNE = "Dune";
const SERIES = "Dix pour cent";

const fill = (key: Parameters<typeof t>[0], values: Record<string, string>) =>
  Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));

const tiles = (page: Page): Locator => page.getByTestId("today-in-progress").getByRole("listitem");
const tile = (page: Page, title: string): Locator => tiles(page).filter({ hasText: title });
const readButton = (page: Page, title: string): Locator =>
  page.getByRole("button", { name: fill("readingDays.todayA11y", { title }), exact: true });
const toast = (page: Page): Locator =>
  page.getByRole("status").filter({ has: page.getByRole("button", { name: t("action.cancel") }) });
const sheet = (page: Page): Locator => page.getByTestId("where-are-you");

/** Dune, the series, then the rose: the one touched last comes first. */
function fixtures() {
  const createdAt = (daysAgo: number) => `${parisDateKey(-daysAgo)}T10:00:00.000Z`;
  const dune = buildItem({
    type: "book",
    title: DUNE,
    author: "Frank Herbert",
    status: "reading",
    createdAt: createdAt(1),
  });
  const series = buildItem({
    type: "movie",
    title: SERIES,
    status: "in_progress",
    mediaKind: "series",
    nextEpisodeKey: "S2E3",
    createdAt: createdAt(2),
  });
  const rose = buildItem({
    type: "book",
    title: ROSE,
    author: "Umberto Eco",
    status: "reading",
    pagesRead: 180,
    pageCount: 640,
    createdAt: createdAt(3),
  });
  return { dune, series, rose };
}

/** Signs in, seeds the three tiles and waits for the service worker (offline reloads). */
async function openSeeded(page: Page) {
  await signIn(page);
  const seeded = fixtures();
  await seedLocal(page, { items: Object.values(seeded) });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await waitForTodayReady(page);
  await expect(tiles(page)).toHaveCount(3);
  return seeded;
}

/** The reading days this device holds for a book, without those kept for the statistics alone. */
function storedDays(page: Page, bookId: string): Promise<{ day: string; page: number | null }[]> {
  return page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction("readingDays").objectStore("readingDays").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return rows
      .filter((row) => row.bookId === id && row.deletedAt === null && !row.insightsOnly)
      .map((row) => ({ day: row.readOn as string, page: row.page as number | null }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }, bookId);
}

async function expectOrder(page: Page, titles: readonly string[]): Promise<void> {
  await expect(tiles(page)).toHaveCount(titles.length);
  for (const [index, title] of titles.entries()) {
    await expect(tiles(page).nth(index)).toContainText(title);
  }
}

async function expectMarked(page: Page, title: string, marked: boolean): Promise<void> {
  const button = readButton(page, title);
  await expect(button).toHaveAttribute("aria-pressed", String(marked));
  await expect(button).toHaveText(t(marked ? "readingDays.todayDone" : "readingDays.today"));
}

test("one tap records today, offline, and « Annuler » takes it back; the tile does not open", async ({
  page,
  context,
}) => {
  const { rose, dune } = await openSeeded(page);
  await page.waitForLoadState("networkidle"); // the opening's own sync
  await context.setOffline(true);
  const requests: string[] = [];
  page.on("request", (request) => {
    // The router fetches the pages of links ahead, « Ta semaine »'s too, which the day has just
    // brought: only a call to the server's data would come from the gesture.
    if (new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });

  await expectMarked(page, ROSE, false);
  await readButton(page, ROSE).tap();
  await expectMarked(page, ROSE, true);
  await expectMarked(page, DUNE, false);
  await expect(toast(page)).toContainText(fill("readingDays.toast.today", { title: ROSE }));
  await expect(page).toHaveURL("/");
  await expect(sheet(page)).toHaveCount(0);
  expect(await storedDays(page, rose.id)).toEqual([{ day: parisDateKey(), page: null }]);
  expect(await storedDays(page, dune.id)).toEqual([]);

  await toast(page)
    .getByRole("button", { name: t("action.cancel") })
    .tap();
  await expectMarked(page, ROSE, false);
  await expect(toast(page)).toHaveCount(0);
  await expect.poll(() => storedDays(page, rose.id)).toEqual([]);
  expect(requests).toEqual([]);
});

test("a second tap adds nothing and opens « Où en es-tu ? »: a page, or « Retirer ce jour »", async ({
  page,
  context,
}) => {
  const { rose } = await openSeeded(page);
  await context.setOffline(true);

  await readButton(page, ROSE).tap();
  await expect(toast(page)).toBeVisible();
  await readButton(page, ROSE).tap();
  await expect(sheet(page)).toBeVisible();
  await expectMarked(page, ROSE, true);
  // The book's page, until one is noted for the day.
  await expect(page.getByTestId("where-are-you-page")).toHaveValue("180");
  expect(await storedDays(page, rose.id)).toEqual([{ day: parisDateKey(), page: null }]);

  await page.getByTestId("where-are-you-page").fill("212");
  await page.getByTestId("where-are-you-save").tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(tile(page, ROSE)).toContainText("p. 212 sur 640");
  expect((await readLocalItem(page, ROSE))?.pagesRead).toBe(212);
  expect(await storedDays(page, rose.id)).toEqual([{ day: parisDateKey(), page: 212 }]);

  // Taken back, with its own « Annuler »; the book's page stays.
  await readButton(page, ROSE).tap();
  await expect(page.getByTestId("where-are-you-page")).toHaveValue("212");
  await page.getByTestId("where-are-you-remove").tap();
  await expect(sheet(page)).toHaveCount(0);
  await expectMarked(page, ROSE, false);
  await expect(toast(page)).toContainText(t("readingDays.toast.removed"));
  await expect.poll(() => storedDays(page, rose.id)).toEqual([]);
  await expect(tile(page, ROSE)).toContainText("p. 212 sur 640");
  await toast(page)
    .getByRole("button", { name: t("action.cancel") })
    .tap();
  await expectMarked(page, ROSE, true);
  await expect.poll(() => storedDays(page, rose.id)).toEqual([{ day: parisDateKey(), page: 212 }]);
});

test("the rest of the tile opens the fiche; a series has no button", async ({ page }) => {
  const { rose } = await openSeeded(page);
  await expect(page.getByTestId("read-today")).toHaveCount(2);
  await expect(tile(page, SERIES).getByRole("button")).toHaveCount(0);

  // The button is beside the link, never inside it (FR-006).
  await expect(page.getByTestId("today-in-progress").locator("a button")).toHaveCount(0);

  const link = tile(page, ROSE).getByRole("link");
  await expect(link).toHaveAttribute("href", `/items/${rose.id}`);
  await link.getByText("p. 180 sur 640").tap();
  await expect(page).toHaveURL(new RegExp(`/items/${rose.id}`));
  expect(await storedDays(page, rose.id)).toEqual([]);
});

test("the marked tile stays in place, and comes first at the next opening", async ({
  page,
  context,
}) => {
  await openSeeded(page);
  await context.setOffline(true);
  await expectOrder(page, [DUNE, SERIES, ROSE]);
  const boxes = () => tiles(page).evaluateAll((all) => all.map((li) => li.getBoundingClientRect()));
  const before = await boxes();

  await readButton(page, ROSE).tap();
  await expect(toast(page)).toBeVisible();
  expect(await boxes()).toEqual(before);
  await readButton(page, ROSE).tap();
  await page.getByTestId("where-are-you-page").fill("212");
  await page.getByTestId("where-are-you-save").tap();
  // The new page comes from the data read after the mark: the order was asked again by then.
  await expect(tile(page, ROSE)).toContainText("p. 212 sur 640");
  await expectOrder(page, [DUNE, SERIES, ROSE]);

  await page.reload();
  await waitForTodayReady(page);
  await expectOrder(page, [ROSE, DUNE, SERIES]);
  await expectMarked(page, ROSE, true);
});

test("after midnight in Paris the button is ready for the new day, in the new order", async ({
  page,
  context,
}) => {
  const { rose } = await openSeeded(page);
  await page.clock.install({ time: lateTonightInParis() });
  await page.reload();
  // The faked clock takes `performance` with it, so no `muni:today-ready` mark here.
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
  await context.setOffline(true);

  await readButton(page, ROSE).tap();
  await expect(toast(page)).toBeVisible();
  await expectMarked(page, ROSE, true);
  const evening = parisDateKey();
  await expect.poll(() => storedDays(page, rose.id)).toEqual([{ day: evening, page: null }]);

  await page.clock.fastForward("20:00");
  const morning = parisDateKey(1);
  const date = formatWeekdayDateFr(morning);
  await expect(page.getByTestId("today-greeting")).toContainText(
    date.charAt(0).toUpperCase() + date.slice(1),
  );
  await expectMarked(page, ROSE, false);
  await expectOrder(page, [ROSE, DUNE, SERIES]);

  await readButton(page, ROSE).tap();
  await expectMarked(page, ROSE, true);
  await expect
    .poll(() => storedDays(page, rose.id))
    .toEqual([
      { day: evening, page: null },
      { day: morning, page: null },
    ]);
});

/** Today at 23:50 on the Paris clock. */
function lateTonightInParis(): Date {
  const asUtc = new Date(`${parisDateKey()}T23:50:00.000Z`);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Paris",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(asUtc),
  );
  // 00 in winter (UTC+1), 01 in summer (UTC+2).
  return new Date(asUtc.getTime() - (hour + 1) * 3_600_000);
}
