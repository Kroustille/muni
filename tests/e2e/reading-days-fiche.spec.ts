import { expect, test, type Locator, type Page } from "@playwright/test";

import { formatMonthYearFr, formatWeekdayDateFr } from "../../src/i18n/format";
import type { Item } from "../../src/domain/item";
import { fieldBox, leaveField, openField, storedRow, typeInField } from "./direct-edit-helpers";
import { signIn, t } from "./list-helpers";
import { openListTab, row, swipeRow } from "./list-row-helpers";
import {
  buildItem,
  buildReadingDays,
  parisDateKey,
  seedLocal,
  storedDays,
  type StoredDay,
} from "./today-helpers";

/**
 * 026 « J'ai lu aujourd'hui » and « Jours de lecture » in a book's fiche (US1 scenarios 4 and 5,
 * US2, SC-002). Every gesture happens offline.
 */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const DUNE = "Dune";
const TODAY = parisDateKey();
const YESTERDAY = parisDateKey(-1);

type BookInput = Partial<Parameters<typeof buildItem>[0]>;

const fill = (key: Parameters<typeof t>[0], values: Record<string, string>) =>
  Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));

const readButton = (page: Page): Locator => page.getByTestId("read-today");
const pages = (page: Page): Locator => page.getByTestId("detail-pages");
const PAGE_COUNT = 640;
const step = (page: Page, way: "less" | "more"): Locator =>
  pages(page).getByRole("button", { name: t(`detail.pages.${way}`) });
/** « p. 212 sur 640 », as the fiche reads it. */
const expectPage = (page: Page, reached: number) =>
  expect(fieldBox(page, "page").getByTestId("edit-read")).toHaveText(
    fill("detail.pages.progress", { page: String(reached), total: String(PAGE_COUNT) }),
  );
/** Types a page in place of the one read, then Return. */
async function typePage(page: Page, reached: string): Promise<void> {
  await typeInField(page, "page", reached);
  await leaveField(page, "enter");
}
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

/** What the book itself holds on the device. */
async function storedBook(page: Page, bookId: string) {
  const book = (await readStore(page, "items")).find((item) => item.id === bookId);
  return { status: book?.status, pagesRead: book?.pagesRead };
}

/** Signs in with one book and its days on the device, opens its fiche and goes offline. */
async function openFiche(page: Page, input: BookInput, days: StoredDay[] = []): Promise<string> {
  await signIn(page);
  const book = buildItem({
    type: "book",
    title: DUNE,
    author: "Frank Herbert",
    pageCount: PAGE_COUNT,
    createdAt: `${parisDateKey(-60)}T10:00:00.000Z`,
    ...input,
  });
  await seedLocal(page, { items: [book], readingDays: await buildReadingDays(book.id, days) });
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
      await step(page, "more").tap();
      await expectPage(page, reached);
    }
    await expectMarked(page, true);
    await expect(toast(page)).toHaveCount(0);
    await expect(dayRows(page)).toHaveCount(1);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 10 }]);

    await step(page, "less").tap();
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 9 }]);
  });

  test("a typed page records today, silently", async ({ page }) => {
    const id = await openFiche(page, { status: "paused", pagesRead: 180 });

    await typePage(page, "212");
    await expectMarked(page, true);
    await expect(toast(page)).toHaveCount(0);
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: 212 }]);
    // A page is not the button: « En pause » stays.
    expect(await storedBook(page, id)).toEqual({ status: "paused", pagesRead: 212 });
  });

  test("− and + stop at the ends; a page above the total is refused, the previous one is back", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 1 });
    await typePage(page, String(PAGE_COUNT + 1));
    await expect(fieldBox(page, "page").getByTestId("edit-message")).toHaveText(
      fill("readingDays.sheet.tooHigh", { total: String(PAGE_COUNT) }),
    );
    await expectPage(page, 1);
    expect(await storedBook(page, id)).toEqual({ status: "reading", pagesRead: 1 });
    expect(await storedDays(page, id)).toEqual([]);

    await step(page, "less").tap();
    await expectPage(page, 0);
    await expect(step(page, "less")).toBeDisabled();
    // Typed, then + at once: it goes on from the page just typed.
    await typeInField(page, "page", String(PAGE_COUNT - 1));
    await step(page, "more").tap();
    await expectPage(page, PAGE_COUNT);
    await expect(step(page, "more")).toBeDisabled();
    await expect
      .poll(() => storedBook(page, id))
      .toEqual({ status: "reading", pagesRead: PAGE_COUNT });
    await expect.poll(() => storedDays(page, id)).toEqual([{ day: TODAY, page: PAGE_COUNT }]);
    await expect(toast(page)).toHaveCount(0);
  });

  test("the button pressed right after typing a page notes it, and opens nothing", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 180 });
    await typeInField(page, "page", "212");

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
      const input = await openField(page, "page");
      if (typed !== null) await input.fill(typed);
      await leaveField(page, "tap");
      await expect(input).toHaveCount(0);
      await expectPage(page, 0);
    }
    await expectMarked(page, false);
    expect(await storedBook(page, id)).toEqual({ status: "reading", pagesRead: null });
    expect(await storedDays(page, id)).toEqual([]);
  });

  test("emptying the page field clears the page and records nothing", async ({ page }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 180 });
    await typeInField(page, "page", "");
    await leaveField(page, "tap");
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

  test("« Lu » in the fiche, then « Annuler »: status, page and finish day are back, nothing is celebrated", async ({
    page,
  }) => {
    const id = await openFiche(page, { status: "reading", pagesRead: 212 });
    const stored = async () => {
      const book = await storedRow<Item>(page, "items", id);
      return [book?.status, book?.pagesRead, book?.finishedOn, book?.finishDateUnknown];
    };
    const before = await stored();
    await statusTab(page, "status.read").tap();
    await expect(toast(page)).toContainText(t("edit.saved.status"));
    await expect(dayRow(page, TODAY)).toContainText(t("readingDays.finished"));
    expect(await stored()).toEqual(["read", null, TODAY, false]);

    await undo(page);
    await expect(statusTab(page, "status.reading")).toHaveAttribute("aria-selected", "true");
    await expectPage(page, 212);
    expect(await stored()).toEqual(before);
    await expectMarked(page, false);
    expect(await storedDays(page, id)).toEqual([]);
    // Neither the book nor a « Premier livre lu » waits behind the toast that has just gone.
    await expect(toast(page)).toHaveCount(0);
    await page.waitForTimeout(1_500);
    await expect(page.getByTestId("celebration-toast")).toHaveCount(0);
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
    await typePage(page, "212");
    await expect(dayRow(page, TODAY)).toContainText(
      `${formatWeekdayDateFr(TODAY)} · ${fill("detail.quotes.pageShort", { page: "212" })}`,
    );

    const box = await removeButton(page, TODAY).boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    await removeButton(page, TODAY).tap();
    await expect(dayRows(page)).toHaveCount(0);
    await expect(toast(page)).toContainText(t("readingDays.toast.removed"));
    await expectMarked(page, false);
    await expectPage(page, 212);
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
    // Saved when the day is left, never while the wheels of an iPhone turn (028).
    await page.getByTestId("finish-date-day").fill(finishedOn);
    await expect(dayRow(page, TODAY)).toBeVisible();
    await page.getByTestId("finish-date-day").press("Enter");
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
