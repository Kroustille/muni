import { expect, test, type Browser, type Page } from "@playwright/test";

import type { ReadingDayWire } from "../../src/domain/reading-day";
import { PHONE, openSecondDevice, signInReady, undoToast } from "./code-projects-helpers";
import { t } from "./list-helpers";
import { litDays, pushBooks, seedBook, SYNC_WITHIN_MS } from "./reading-days-seed";
import { parisDateKey, storedDays, type StoredDay } from "./today-helpers";

/**
 * 026 T2641: two devices, offline (FR-025, edge cases). The same book and day marked on both is
 * one day and different days are all kept; the later of a removal and a new gesture wins; a
 * deleted book takes its days away on every screen, and brings them back. `sync-parallel.spec.ts`
 * covers the group's place in the sync (one pull of its own, at the same time as the others).
 */

test.use(PHONE);

const DUNE = "Dune";
const TODAY = parisDateKey();
const YESTERDAY = parisDateKey(-1);

const pageField = (page: Page) =>
  page.getByTestId("detail-pages").getByLabel(t("books.pagesRead"), { exact: true });
const dayRow = (page: Page, day: string) =>
  page.locator(`[data-testid=reading-day][data-day="${day}"]`);

/** The account's live days of the book on the server. */
async function serverDays(page: Page, bookId: string): Promise<StoredDay[]> {
  const response = await page.request.get("/api/sync/reading-days/pull?limit=500");
  expect(response.ok()).toBe(true);
  const { days } = (await response.json()) as { days: ReadingDayWire[] };
  return days
    .filter((day) => day.book_id === bookId && day.deleted_at === null)
    .map((day) => ({ day: day.read_on, page: day.page }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Reloads both devices (each sync starts with the page) until they and the server agree. */
async function expectConverged(
  devices: Page[],
  bookId: string,
  expected: StoredDay[],
): Promise<void> {
  await expect(async () => {
    expect(await serverDays(devices[0]!, bookId)).toEqual(expected);
    for (const device of devices) {
      await device.reload();
      await expect.poll(() => storedDays(device, bookId), { timeout: 2_000 }).toEqual(expected);
    }
  }).toPass({ timeout: SYNC_WITHIN_MS });
  for (const device of devices) {
    await expect(device.getByTestId("reading-day")).toHaveCount(expected.length);
  }
}

/** Two devices of one account, each with the fiche of a book « En cours » open. */
async function twoFiches(page: Page, browser: Browser) {
  await signInReady(page);
  const book = seedBook({ title: DUNE, status: "reading", pagesRead: 100, pageCount: 640 });
  await pushBooks(page, [book]);
  const other = await openSecondDevice(browser, page);
  for (const device of [page, other]) {
    await device.goto("/");
    await expect(device.getByTestId("today-in-progress")).toContainText(DUNE, {
      timeout: SYNC_WITHIN_MS,
    });
    await device.goto(`/items/${book.id}`);
    await expect(device.getByTestId("reading-days-section")).toBeVisible();
  }
  return { other, id: book.id };
}

async function setOffline(devices: Page[], offline: boolean): Promise<void> {
  for (const device of devices) await device.context().setOffline(offline);
}

/** « Autre jour… », the day, « Noter ce jour ». */
async function pickDay(page: Page, day: string): Promise<void> {
  await page.getByTestId("reading-days-other").tap();
  await page.getByTestId("project-day-input").fill(day);
  await page.getByTestId("project-day-picker-confirm").tap();
  await expect(dayRow(page, day)).toBeVisible();
}

test("marked offline on both: the same day is one day, different days are all kept", async ({
  page,
  browser,
}) => {
  const { other, id } = await twoFiches(page, browser);
  const [mine, theirs] = [parisDateKey(-3), parisDateKey(-5)];

  await setOffline([page, other], true);
  for (const [device, day] of [
    [page, mine],
    [other, theirs],
  ] as const) {
    await device.getByTestId("read-today").tap();
    await device.getByTestId("reading-days-yesterday").tap();
    await expect(dayRow(device, YESTERDAY)).toBeVisible();
    await pickDay(device, day);
    await expect(device.getByTestId("reading-day")).toHaveCount(3);
  }
  await setOffline([page, other], false);

  await expectConverged(
    [page, other],
    id,
    [theirs, mine, YESTERDAY, TODAY].map((day) => ({ day, page: null })),
  );
  for (const device of [page, other]) {
    await expect(device.getByTestId("reading-days-count")).toHaveText(
      t("readingDays.count_other").replace("{count}", "4"),
    );
  }
  await other.context().close();
});

test("removed on one, recorded on the other: the later gesture wins, both ways", async ({
  page,
  browser,
}) => {
  const { other, id } = await twoFiches(page, browser);
  await page.getByTestId("read-today").tap();
  await expectConverged([page, other], id, [{ day: TODAY, page: null }]);

  const remove = async (device: Page) => {
    await dayRow(device, TODAY).getByTestId("reading-day-remove").tap();
    await expect(dayRow(device, TODAY)).toHaveCount(0);
  };
  const reach = async (device: Page, reached: string) => {
    await pageField(device).fill(reached);
    await pageField(device).press("Enter");
    await expect(dayRow(device, TODAY)).toContainText(
      t("detail.quotes.pageShort").replace("{page}", reached),
    );
  };

  // Removed here first, a new page there later: the evening counts.
  await setOffline([page, other], true);
  await remove(page);
  await reach(other, "120");
  await setOffline([page, other], false);
  await expectConverged([page, other], id, [{ day: TODAY, page: 120 }]);
  await expect(page.getByTestId("read-today")).toHaveAttribute("aria-pressed", "true");

  // A new page there first, removed here later: it does not, and the book keeps the new page.
  await setOffline([page, other], true);
  await reach(other, "140");
  await remove(page);
  await setOffline([page, other], false);
  await expectConverged([page, other], id, []);
  for (const device of [page, other]) {
    await expect(pageField(device)).toHaveValue("140");
    await expect(device.getByTestId("read-today")).toHaveAttribute("aria-pressed", "false");
  }
  await other.context().close();
});

test("a deleted book takes its days away everywhere, and brings them back", async ({
  page,
  browser,
}) => {
  // The toast of the deletion is held on screen while the other device looks.
  await page.clock.install();
  const { other, id } = await twoFiches(page, browser);
  await page.getByTestId("read-today").tap();
  await page.getByTestId("reading-days-yesterday").tap();
  const days = [YESTERDAY, TODAY].map((day) => ({ day, page: null }));
  await expectConverged([page, other], id, days);

  const lines = other.locator('[data-testid=timeline-entry][data-kind="reading"]');
  const week = other.getByTestId("today-week");
  // The grid shows the current year: on 1 January, yesterday is not in it.
  const thisYear = [YESTERDAY, TODAY].filter((day) => day.slice(0, 4) === TODAY.slice(0, 4));
  /** The three screens that look back, on the other device. */
  const expectShown = async (shown: boolean) => {
    await expect(async () => {
      await other.goto("/souvenirs");
      await expect(other.getByTestId("timeline-filters")).toBeVisible({ timeout: 2_000 });
      await expect(lines.filter({ hasText: DUNE })).toHaveCount(shown ? 2 : 0, { timeout: 2_000 });
    }).toPass({ timeout: SYNC_WITHIN_MS });
    await other.goto("/");
    await expect(other.locator("main[data-today-ready]")).toBeVisible();
    // « 1 jour » on a Monday, whose yesterday was last week.
    if (shown) await expect(week).toContainText(/jours? de lecture/);
    else await expect(week).toHaveCount(0);
    await other.goto("/books/insights");
    await expect(other.getByTestId("reading-heatmap")).toBeVisible();
    await expect.poll(() => litDays(other)).toEqual(shown ? thisYear : []);
  };
  await expectShown(true);

  await page.getByTestId("detail-delete").tap();
  await expect(undoToast(page)).toBeVisible();
  await expect
    .poll(
      async () => {
        const response = await page.request.get("/api/sync/pull?limit=500");
        const { items } = (await response.json()) as {
          items: { id: string; deleted_at: string | null }[];
        };
        return items.find((item) => item.id === id)?.deleted_at ?? null;
      },
      { intervals: [200] },
    )
    .not.toBeNull();
  // A moment ahead: the page's clock runs on until the pause reaches it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));
  await expectShown(false);

  await page.clock.resume();
  await undoToast(page)
    .getByRole("button", { name: t("action.undo") })
    .tap();
  await expectShown(true);
  expect(await storedDays(other, id)).toEqual(days);
  expect(await storedDays(page, id)).toEqual(days);
  await other.context().close();
});
