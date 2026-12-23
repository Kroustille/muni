import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  addItem,
  closeQuickAdd,
  fillQuickAdd,
  openItem,
  openList,
  openQuickAddType,
  readLocalItem,
  selectors,
  signIn,
  t,
  tapQuickAddManualRow,
  quickAdd,
} from "./list-helpers";
import { formatCalendarDateFr } from "../../src/i18n/format";
import type { Item } from "../../src/domain/item";
import { fieldBox, leaveField, openField, storedRow } from "./direct-edit-helpers";
import { stampOn } from "./reading-days-seed";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/**
 * « Terminé quand ? » / « Vu quand ? » (002/003): a book or film marked Lu / Vu long ago, or on a
 * day you no longer know, stays in the library but is never this week's reading.
 */

const finish = (scope: Locator | Page, choice: "today" | "other" | "unknown") =>
  scope.getByTestId(`finish-date-${choice}`);

/** Adds a title-only book or film from quick add, marks it finished and returns its row. */
async function addFinished(page: Page, kind: "book" | "movie", title: string): Promise<Locator> {
  await openQuickAddType(page, kind);
  await fillQuickAdd(page, title);
  const row = await tapQuickAddManualRow(page);
  await quickAdd.status(row, kind === "book" ? "read" : "watched").click();
  await expect(finish(row, "today")).toHaveAttribute("aria-pressed", "true");
  return row;
}

/** The lines of the Fil de vie that show `title`. */
const threadLines = (page: Page, title: string) =>
  page.getByTestId("timeline-entry").filter({ hasText: title });

/** A part of the period's summary: `book`, `movie`… */
const summaryPart = (page: Page, kind: string) =>
  page.locator(`[data-testid="timeline-summary-part"][data-kind="${kind}"]`);

/**
 * Not in « Ta semaine », nor in this week on the Fil de vie. The thread goes on into the past: a
 * title dated in an older period stands once, under « Plus tôt »; one without a day, nowhere.
 */
async function expectNotThisWeek(
  page: Page,
  title: string,
  where: "nowhere" | "earlier",
): Promise<void> {
  await page.goto("/");
  await waitForTodayReady(page);
  await expect(page.getByTestId("today-week")).toHaveCount(0);

  await page.goto("/souvenirs");
  // Loaded: the period, or the message of an account whose thread holds nothing yet.
  await expect(
    page.getByTestId("timeline-period").or(page.getByTestId("memories-timeline-empty")),
  ).toBeVisible();
  await expect(threadLines(page, title)).toHaveCount(where === "earlier" ? 1 : 0);
  for (const kind of ["book", "movie"]) await expect(summaryPart(page, kind)).toHaveCount(0);
  if (where === "earlier") {
    const mark = page.getByTestId("timeline-earlier");
    await expect(mark).toHaveCount(1);
    const above = page.locator(
      'xpath=//*[@data-testid="timeline-entry"][following::*[@data-testid="timeline-earlier"]]',
    );
    await expect(above.filter({ hasText: title })).toHaveCount(0);
  }
}

/** The year's summary counts it, and its line opens the thread. */
async function expectInYear(
  page: Page,
  year: number,
  kind: "book" | "movie",
  title: string,
): Promise<void> {
  await page.goto(`/souvenirs?period=year&date=${year}-06-15`);
  await expect(page.getByTestId("timeline-period-label")).toHaveText(`Année ${year}`);
  await expect(summaryPart(page, kind)).toHaveText(
    kind === "book" ? "1 livre terminé" : "1 film vu",
  );
  await expect(
    threadLines(page, title).getByRole("link", { name: new RegExp(title) }),
  ).toBeVisible();
}

test.describe("finish date of books and films", () => {
  test("a book read « Je ne sais plus » is in Lus, but not in Ta semaine nor the fil de vie", async ({
    page,
  }) => {
    await signIn(page);
    const title = `Lu jadis ${Date.now()}`;
    const row = await addFinished(page, "book", title);
    await finish(row, "unknown").click();
    await expect(finish(row, "unknown")).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ status: "read", finishedOn: null, finishDateUnknown: true });
    await closeQuickAdd(page);

    await openList(page, "books");
    await page.getByTestId("list-tab-read").click();
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();

    await expectNotThisWeek(page, title, "nowhere");
  });

  test("« Une autre date » 12 mars 2019: the detail says it and 2019 counts it", async ({
    page,
  }) => {
    await signIn(page);
    const title = `Lu en 2019 ${Date.now()}`;
    const row = await addFinished(page, "book", title);
    await finish(row, "other").click();
    await row.getByTestId("finish-date-day").fill("2019-03-12");
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ finishedOn: "2019-03-12", finishDateUnknown: false });
    await closeQuickAdd(page);

    await openList(page, "books");
    await openItem(page, title);
    await expect(page.getByTestId("detail-status-chip")).toHaveText("Lu le 12 mars 2019");
    // Answered already: the page doesn't ask again, and the chip opens on that day.
    await expect(page.getByTestId("finish-date")).toHaveCount(0);
    const days = await openField(page, "finishedOn");
    await expect(days.getByTestId("date-sheet-other")).toHaveAttribute("aria-pressed", "true");

    await expectNotThisWeek(page, title, "earlier");
    await expectInYear(page, 2019, "book", title);
  });

  test("« Aujourd'hui » stays one tap and counts this week", async ({ page }) => {
    await signIn(page);
    const title = `Lu ce jour ${Date.now()}`;
    await addFinished(page, "book", title);
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ finishedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    await closeQuickAdd(page);

    await page.goto("/");
    await expect(page.getByTestId("today-week")).toContainText("1 livre terminé");
  });

  test("the detail edits the day; moving back to En cours clears it", async ({ page }) => {
    await signIn(page);
    const title = `Détail ${Date.now()}`;
    await addItem(page, "book", title);
    await openList(page, "books");
    await openItem(page, title);

    await page
      .getByTestId("detail-status")
      .getByRole("tab", { name: selectors.statusRead })
      .click();
    await expect(finish(page, "today")).toHaveAttribute("aria-pressed", "true");
    await finish(page, "unknown").click();
    await expect(page.getByTestId("detail-status-chip")).toHaveText(t("detail.status.readUnknown"));
    await page.reload();
    await expect(page.getByTestId("detail-status-chip")).toHaveText(t("detail.status.readUnknown"));
    await expect(page.getByTestId("finish-date")).toHaveCount(0);

    await page
      .getByTestId("detail-status")
      .getByRole("tab", { name: selectors.statusReading })
      .click();
    await expect(page.getByTestId("finish-date")).toHaveCount(0);
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ status: "reading", finishedOn: null, finishDateUnknown: false });
  });
});

test.describe("« Vu quand ? » for films", () => {
  test("an old film « Je ne sais plus » is in Vus, not in Ta semaine nor the fil de vie", async ({
    page,
  }) => {
    await signIn(page);
    const title = `Film jadis ${Date.now()}`;
    const row = await addFinished(page, "movie", title);
    await expect(row.getByTestId("finish-date")).toContainText(t("finishDate.question.movie"));
    await finish(row, "unknown").click();
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ status: "watched", watchedAt: null, finishDateUnknown: true });
    await closeQuickAdd(page);

    await openList(page, "movies");
    await page.getByTestId("list-tab-watched").click();
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();

    await expectNotThisWeek(page, title, "nowhere");
  });

  test("« Une autre date » dates the film: detail, then 2019 on the fil de vie", async ({
    page,
  }) => {
    await signIn(page);
    const title = `Film 2019 ${Date.now()}`;
    const row = await addFinished(page, "movie", title);
    await finish(row, "other").click();
    await row.getByTestId("finish-date-day").fill("2019-03-12");
    await expect
      .poll(() => readLocalItem(page, title))
      .toMatchObject({ watchedAt: "2019-03-12", finishDateUnknown: false });
    await closeQuickAdd(page);

    await openList(page, "movies");
    await openItem(page, title);
    await expect(page.getByTestId("detail-status-chip")).toHaveText("Vu le 12 mars 2019");

    await expectNotThisWeek(page, title, "earlier");
    await expectInYear(page, 2019, "movie", title);
  });
});

test.describe("the finish day on the page: asked once, then behind its chip (028)", () => {
  const question = (page: Page) => page.getByTestId("finish-date");
  const chip = (page: Page) => page.getByTestId("detail-status-chip");
  const toast = (page: Page) => page.getByTestId("undo-toast");
  const finishDay = async (page: Page, { id }: Item) => {
    const row = (await storedRow<Item>(page, "items", id))!;
    return row.type === "book"
      ? [row.finishedOn, row.finishDateUnknown]
      : [row.watchedAt, row.finishDateUnknown];
  };

  async function openWork(page: Page, item: Item): Promise<void> {
    await signIn(page);
    await seedLocal(page, { items: [item] });
    await page.goto(`/items/${item.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.title);
  }

  test("« Lu » asks; the question stays while it is answered, and folds with the next field", async ({
    page,
  }) => {
    const book = buildItem({ type: "book", title: "Jacaranda", status: "reading" });
    await openWork(page, book);
    await expect(question(page)).toHaveCount(0);
    // A plain chip: nothing to touch yet.
    await expect(fieldBox(page, "finishedOn")).toHaveCount(0);

    const read = page
      .getByTestId("detail-status")
      .getByRole("tab", { name: selectors.statusRead });
    await read.click();
    for (const answer of ["unknown", "today"] as const) {
      await finish(page, answer).click();
      await expect(finish(page, answer)).toHaveAttribute("aria-pressed", "true");
    }
    await expect.poll(() => finishDay(page, book)).toEqual([parisDateKey(), false]);

    // Still there while the impressions are typed: they don't move under the cursor.
    await openField(page, "notes");
    await page.keyboard.type("Oh !");
    await expect(question(page)).toBeVisible();
    await leaveField(page, "ok");
    await expect(question(page)).toHaveCount(0);
    await openField(page, "notes");
    await leaveField(page, "escape");
    await expect(question(page)).toHaveCount(0);

    // « Annuler » of another « Lu » takes the question with it.
    await page
      .getByTestId("detail-status")
      .getByRole("tab", { name: selectors.statusReading })
      .click();
    await expect(fieldBox(page, "finishedOn")).toHaveCount(0);
    await read.click();
    await expect(question(page)).toBeVisible();
    await page.getByTestId("undo-toast-action").click();
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => finishDay(page, book)).toEqual([null, false]);
  });

  test("the chip opens the four answers; one tap saves, with « Annuler »", async ({ page }) => {
    const before = parisDateKey(-9);
    const book = buildItem({
      type: "book",
      title: "Jacaranda",
      status: "read",
      finishedOn: before,
    });
    await openWork(page, book);
    const says = (day: string) =>
      t("detail.status.readOn").replace("{date}", formatCalendarDateFr(day, parisDateKey()));

    for (const [answer, text, stored] of [
      ["today", says(parisDateKey()), [parisDateKey(), false]],
      ["yesterday", says(parisDateKey(-1)), [parisDateKey(-1), false]],
      ["unknown", t("detail.status.readUnknown"), [null, true]],
    ] as const) {
      const days = await openField(page, "finishedOn");
      await expect(days.getByRole("heading")).toHaveText(t("finishDate.question.book"));
      await days.getByTestId(`date-sheet-${answer}`).click();
      await expect(page.getByTestId("date-sheet")).toHaveCount(0);
      await expect(chip(page)).toHaveText(text);
      await expect(toast(page)).toContainText(t("edit.saved.date"));
      expect(await finishDay(page, book)).toEqual(stored);
      await page.getByTestId("undo-toast-action").click();
      await expect(chip(page)).toHaveText(says(before));
      expect(await finishDay(page, book)).toEqual([before, false]);
    }
  });

  test("a film finished before the question: its month shows, and a day picked records it", async ({
    page,
  }) => {
    const film = buildItem(
      { type: "movie", title: "Dark", status: "watched" },
      { status: stampOn("2026-03-15") },
    );
    await openWork(page, film);
    await expect(chip(page)).toHaveText("Vu en mars 2026");
    const days = await openField(page, "finishedOn");
    await expect(days.getByRole("heading")).toHaveText(t("finishDate.question.movie"));
    await expect(days.locator('[aria-pressed="true"]')).toHaveCount(0);
    await days.getByTestId("date-sheet-yesterday").click();
    await expect.poll(() => finishDay(page, film)).toEqual([parisDateKey(-1), false]);
    await page.getByTestId("undo-toast-action").click();
    await expect(chip(page)).toHaveText("Vu en mars 2026");
  });
});
