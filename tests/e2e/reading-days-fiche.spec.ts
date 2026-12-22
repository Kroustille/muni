import { expect, test, type Locator, type Page } from "@playwright/test";

import { readingDayId } from "../../src/domain/reading-day";
import { formatMonthYearFr, formatWeekdayDateFr } from "../../src/i18n/format";
import { editItem, saveItem, signIn, t } from "./list-helpers";
import { openListTab, row, swipeRow } from "./list-row-helpers";
import { buildItem, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 026 « J'ai lu aujourd'hui » and « Jours de lecture » in a book's fiche (US1 scenarios 4 and 5,
 * US2, SC-002). Every gesture happens offline.
 */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const DUNE = "Dune";
const TODAY = parisDateKey();
const YESTERDAY = parisDateKey(-1);

type BookInput = Partial<Parameters<typeof buildItem>[0]>;
type StoredDay = { day: string; page: number | null };

const fill = (key: Parameters<typeof t>[0], values: Record<string, string>) =>
  Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));

const readButton = (page: Page): Locator => page.getByTestId("read-today");
const pages = (page: Page): Locator => page.getByTestId("detail-pages");
const pageField = (page: Page): Locator => pages(page).getByLabel(t("books.pagesRead"));
const statusTab = (page: Page, key: Parameters<typeof t>[0]): Locator =>
  page.getByTestId("detail-status").getByRole("tab", { name: t(key), exact: true });
const toast = (page: Page): Locator =>
  page.getByRole("status").filter({ has: page.getByRole("button", { name: t("action.cancel") }) });
const undo = (page: Page) =>
  toast(page)
    .getByRole("button", { name: t("action.cancel") })
    .tap();
const count = (page: Page): Locator => page.getByTestId("reading-days-count");
const notice = (page: Page): Locator => page.getByTestId("reading-days-notice");
const dayRows = (page: Page): Locator => page.getByTestId("reading-day");
const dayRow = (page: Page, day: string): Locator =>
  page.locator(`[data-testid=reading-day][data-day="${day}"]`);
const removeButton = (page: Page, day: string): Locator =>
  dayRow(page, day).getByRole("button", {
    name: fill("readingDays.removeA11y", { date: formatWeekdayDateFr(day) }),
  });

async function expectMarked(page: Page, marked: boolean): Promise<void> {
  await expect(readButton(page)).toHaveAttribute("aria-pressed", String(marked));
  await expect(readButton(page)).toHaveText(
    t(marked ? "readingDays.todayDone" : "readingDays.today"),
  );
}

async function readStore(page: Page, store: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction(name).objectStore(name).getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    db.close();
    return rows;
  }, store);
}

/** The days this device holds for the book, without those kept for the statistics alone. */
async function storedDays(page: Page, bookId: string): Promise<StoredDay[]> {
  const rows = await readStore(page, "readingDays");
  return rows
    .filter((day) => day.bookId === bookId && day.deletedAt === null && !day.insightsOnly)
    .map((day) => ({ day: day.readOn as string, page: day.page as number | null }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** What the book itself holds on the device. */
async function storedBook(page: Page, bookId: string) {
  const book = (await readStore(page, "items")).find((item) => item.id === bookId);
  return { status: book?.status, pagesRead: book?.pagesRead };
}

async function seedDays(page: Page, bookId: string, days: StoredDay[]): Promise<void> {
  const rows = await Promise.all(
    days.map(async ({ day, page: reached }) => ({
      id: await readingDayId(bookId, day),
      bookId,
      readOn: day,
      page: reached,
      insightsOnly: false,
      createdAt: `${day}T20:00:00.000Z`,
      deletedAt: null,
      fieldsUpdatedAt: {},
    })),
  );
  await page.evaluate(async (toWrite) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("readingDays", "readwrite");
      for (const day of toWrite) tx.objectStore("readingDays").put(day);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, rows);
}

/** Signs in with one book and its days on the device, opens its fiche and goes offline. */
async function openFiche(page: Page, input: BookInput, days: StoredDay[] = []): Promise<string> {
  await signIn(page);
  const book = buildItem({
    type: "book",
    title: DUNE,
    author: "Frank Herbert",
    pageCount: 640,
    createdAt: `${parisDateKey(-60)}T10:00:00.000Z`,
    ...input,
  });
  await seedLocal(page, { items: [book] });
  await seedDays(page, book.id, days);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`/items/${book.id}`);
  await expect(page.getByTestId("reading-days-section")).toBeVisible();
  await page.context().setOffline(true);
  return book.id;
}

/** « Autre jour… », the day, « Noter ce jour ». */
async function pickDay(page: Page, day: string): Promise<void> {
  await page.getByTestId("reading-days-other").tap();
  await page.getByTestId("project-day-input").fill(day);
  await page.getByTestId("project-day-picker-confirm").tap();
}

test.describe("« J'ai lu aujourd'hui » in the fiche (US1)", () => {
  test("ten taps on + record one day, with the last page and no toast", async ({ page }) => {
    const id = await openFiche(page, { status: "reading" });
    await expectMarked(page, false);

    for (let reached = 1; reached <= 10; reached += 1) {
      await pages(page)
        .getByRole("button", { name: t("detail.pages.more") })
        .tap();
      await expect(pageField(page)).toHaveValue(String(reached));
    }
    await expectMarked(page, true);
    await expect(toast(page)).toHaveCount(0);
    await expect(dayRows(page)).toHaveCount(1);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 10 }]);

    await pages(page)
      .getByRole("button", { name: t("detail.pages.less") })
      .tap();
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 9 }]);
  });

  test("a typed page and the edit form record today, silently", async ({ page }) => {
    const id = await openFiche(page, { status: "paused", pagesRead: 180 });

    await pageField(page).fill("212");
    await pageField(page).press("Enter");
    await expectMarked(page, true);
    await expect(toast(page)).toHaveCount(0);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 212 }]);
    // A page is not the button: « En pause » stays.
    expect(await storedBook(page, id)).toEqual({ status: "paused", pagesRead: 212 });

    await removeButton(page, TODAY).tap();
    await expectMarked(page, false);
    await editItem(page);
    await page.getByLabel(t("books.pagesRead")).fill("230");
    await saveItem(page);
    await expectMarked(page, true);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 230 }]);
  });

  test("the button pressed right after typing a page notes it, and opens nothing", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 180 });
    await pageField(page).fill("212");

    // The field saves on the press itself: the button is already marked when the finger lifts.
    await readButton(page).hover();
    await page.mouse.down();
    await expectMarked(page, true);
    await page.mouse.up();
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 212 }]);
    await expect(page.getByTestId("where-are-you")).toHaveCount(0);

    // A new press is a new gesture.
    await readButton(page).tap();
    await expect(page.getByTestId("where-are-you-page")).toHaveValue("212");
  });

  test("leaving the empty page field records nothing", async ({ page }) => {
    const id = await openFiche(page, { status: "reading" });
    for (const typed of [null, "", "0"]) {
      await pageField(page).focus();
      if (typed !== null) await pageField(page).fill(typed);
      await pageField(page).blur();
      await expect(pageField(page)).toHaveValue("0");
    }
    await expectMarked(page, false);
    expect(await storedBook(page, id)).toEqual({ status: "reading", pagesRead: null });
    expect(await storedDays(page, id)).toEqual([]);
  });

  test("emptying the page field clears the page and records nothing", async ({ page }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 180 });
    await pageField(page).fill("");
    await pageField(page).blur();
    await expect.poll(() => storedBook(page, id)).toEqual({ status: "reading", pagesRead: null });
    await expectMarked(page, false);
    expect(await storedDays(page, id)).toEqual([]);
  });

  for (const [status, tab, pagesRead] of [
    ["to_read", "status.to_read", null],
    ["paused", "status.paused", 180],
  ] as const) {
    test(`a « ${t(tab)} » book moves to « En cours », and « Annuler » restores both`, async ({
      page,
    }) => {
      const id = await openFiche(page, { status, pagesRead });
      await readButton(page).tap();
      await expectMarked(page, true);
      await expect(toast(page)).toContainText(fill("readingDays.toast.started", { title: DUNE }));
      await expect(statusTab(page, "status.reading")).toHaveAttribute("aria-selected", "true");
      await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: null }]);

      await undo(page);
      await expectMarked(page, false);
      await expect(statusTab(page, tab)).toHaveAttribute("aria-selected", "true");
      expect(await storedDays(page, id)).toEqual([]);
      expect(await storedBook(page, id)).toEqual({ status, pagesRead });
    });
  }

  test("a « Lu » book stays « Lu », with its finish day", async ({ page }) => {
    const finishedOn = parisDateKey(-30);
    const id = await openFiche(page, { status: "read", finishedOn });
    await readButton(page).tap();
    await expect(toast(page)).toContainText(fill("readingDays.toast.today", { title: DUNE }));
    await expectMarked(page, true);
    await expect(statusTab(page, "status.read")).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: null }]);
    await expect(dayRow(page, finishedOn)).toContainText(t("readingDays.finished"));
  });

  test("« Lu » from the list, then « Annuler », puts the page back and records nothing", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 212 });
    await page.goto("/lists/books");
    await openListTab(page, "reading");
    await swipeRow(row(page, DUNE), "right");
    await expect(toast(page)).toBeVisible();
    await expect.poll(() => storedBook(page, id)).toEqual({ status: "read", pagesRead: null });
    await undo(page);
    await expect.poll(() => storedBook(page, id)).toEqual({ status: "reading", pagesRead: 212 });

    // A new opening looks for days no row holds yet: the page put back is not one.
    await page.goto(`/items/${id}`);
    await expect(page.getByTestId("reading-days-section")).toBeVisible();
    await expectMarked(page, false);
    await expect(dayRows(page)).toHaveCount(0);
    expect(await storedDays(page, id)).toEqual([]);
  });
});

test.describe("« Jours de lecture » (US2)", () => {
  test("« Hier » takes one tap, « Autre jour… » three, each with « Annuler »", async ({ page }) => {
    const id = await openFiche(page, { status: "to_read" });
    const book = await storedBook(page, id);
    await expect(count(page)).toHaveCount(0);
    await expect(dayRows(page)).toHaveCount(0);

    await page.getByTestId("reading-days-yesterday").tap();
    await expect(toast(page)).toContainText(t("readingDays.toast.yesterday"));
    await expect(dayRow(page, YESTERDAY)).toBeVisible();
    await expect(count(page)).toHaveText(t("readingDays.count_one").replace("{count}", "1"));
    await undo(page);
    await expect(dayRows(page)).toHaveCount(0);
    await page.getByTestId("reading-days-yesterday").tap();
    await expect(dayRow(page, YESTERDAY)).toBeVisible();

    const earlier = parisDateKey(-10);
    await pickDay(page, earlier);
    await expect(page.getByTestId("reading-day-picker")).toHaveCount(0);
    await expect(toast(page)).toContainText(
      fill("readingDays.toast.day", { date: formatWeekdayDateFr(earlier) }),
    );
    await expect(count(page)).toHaveText(t("readingDays.count_other").replace("{count}", "2"));
    await undo(page);
    await expect(dayRow(page, earlier)).toHaveCount(0);

    // A past day moves neither the status nor the page, and today is still to note.
    expect(await storedBook(page, id)).toEqual(book);
    await expectMarked(page, false);
    expect(await storedDays(page, id)).toEqual([{ day: YESTERDAY, page: null }]);
  });

  test("tomorrow cannot be picked, and a noted day answers « Déjà noté. »", async ({ page }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 212 }, [
      { day: YESTERDAY, page: 200 },
    ]);

    await page.getByTestId("reading-days-other").tap();
    await expect(page.getByTestId("project-day-input")).toHaveAttribute("max", TODAY);
    await page.getByTestId("project-day-input").fill(parisDateKey(1));
    await page.getByTestId("project-day-picker-confirm").tap();
    await expect(page.getByTestId("reading-day-picker")).toContainText(
      t("codeProjects.dayPicker.future"),
    );
    await page.getByTestId("project-day-input").fill(YESTERDAY);
    await page.getByTestId("project-day-picker-confirm").tap();
    await expect(page.getByTestId("reading-day-picker")).toHaveCount(0);
    await expect(notice(page)).toHaveText(t("readingDays.already"));

    await page.getByTestId("reading-days-yesterday").tap();
    await expect(notice(page)).toHaveText(t("readingDays.already"));
    await expect(toast(page)).toHaveCount(0);
    expect(await storedDays(page, id)).toEqual([{ day: YESTERDAY, page: 200 }]);

    // The next gesture clears it.
    await removeButton(page, YESTERDAY).tap();
    await expect(notice(page)).toBeEmpty();
  });

  test("« Retirer ce jour » leaves the book's page, and « Annuler » restores the day with its page", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 180 });
    await pageField(page).fill("212");
    await pageField(page).press("Enter");
    await expect(dayRow(page, TODAY)).toContainText(
      `${formatWeekdayDateFr(TODAY)} · ${fill("detail.quotes.pageShort", { page: "212" })}`,
    );

    const box = await removeButton(page, TODAY).boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    await removeButton(page, TODAY).tap();
    await expect(dayRows(page)).toHaveCount(0);
    await expect(toast(page)).toContainText(t("readingDays.toast.removed"));
    await expectMarked(page, false);
    await expect(pageField(page)).toHaveValue("212");
    expect(await storedBook(page, id)).toEqual({ status: "reading", pagesRead: 212 });

    await undo(page);
    await expectMarked(page, true);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 212 }]);
  });

  test("the finish day reads « Terminé », cannot be removed and follows « Terminé quand ? »", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 600 });
    await statusTab(page, "status.read").tap();
    await expect(dayRow(page, TODAY)).toContainText(t("readingDays.finished"));
    await expect(dayRow(page, TODAY).getByRole("button")).toHaveCount(0);
    await expectMarked(page, true);
    // « 1 livre terminé » is not also « 1 jour de lecture » (FR-016).
    await expect(count(page)).toHaveCount(0);

    // The sheet of the finish day offers no « Retirer ce jour » either.
    await readButton(page).tap();
    await expect(page.getByTestId("where-are-you")).toBeVisible();
    await expect(page.getByTestId("where-are-you-remove")).toHaveCount(0);
    await page
      .getByTestId("where-are-you")
      .getByRole("button", { name: t("action.cancel") })
      .tap();

    const finishedOn = parisDateKey(-5);
    await page.getByTestId("finish-date-other").tap();
    await page.getByTestId("finish-date-day").fill(finishedOn);
    await expect(dayRow(page, finishedOn)).toContainText(t("readingDays.finished"));
    await expect(dayRow(page, TODAY)).toHaveCount(0);
    await expectMarked(page, false);
    expect(await storedDays(page, id)).toEqual([]);
  });

  test("twelve days show ten, then « Voir plus »; everything is there after an offline reload", async ({
    page,
  }) => {
    const seeded = Array.from({ length: 12 }, (_, index) => ({
      day: parisDateKey(-3 * (index + 1)),
      page: 240 - 20 * index,
    }));
    await openFiche(page, { status: "reading", pagesRead: 240 }, seeded);

    const twelve = t("readingDays.count_other").replace("{count}", "12");
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(count(page)).toHaveText(twelve);
      await expect(dayRows(page)).toHaveCount(10);
      await page.getByTestId("reading-days-more").tap();
      await expect(dayRows(page)).toHaveCount(12);
      await expect(page.getByTestId("reading-days-more")).toHaveCount(0);
    }

    // Newest first, under their months.
    const shown = await dayRows(page).evaluateAll((rows) =>
      rows.map((element) => element.getAttribute("data-day")),
    );
    expect(shown).toEqual(seeded.map(({ day }) => day));
    const months = [...new Set(seeded.map(({ day }) => formatMonthYearFr(day.slice(0, 7))))];
    await expect(
      page.getByTestId("reading-days-section").getByRole("heading", { level: 3 }),
    ).toHaveText(months.map((month) => new RegExp(month, "iu")));
  });
});
