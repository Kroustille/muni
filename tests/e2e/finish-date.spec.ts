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
import { waitForTodayReady } from "./today-helpers";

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

async function expectNotThisWeek(page: Page, title: string): Promise<void> {
  await page.goto("/");
  await waitForTodayReady(page);
  await expect(page.getByTestId("today-week")).toHaveCount(0);
  await page.goto("/recap");
  await expect(page.getByRole("heading", { name: t("recap.title") })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
}

async function expectInRecapYear(page: Page, year: number, title: string): Promise<void> {
  await page.goto(`/recap?period=year&date=${year}-06-15`);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
}

test.describe("finish date of books and films", () => {
  test("a book read « Je ne sais plus » is in Lus, but not in Ta semaine nor the récap", async ({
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

    await expectNotThisWeek(page, title);
  });

  test("« Une autre date » 12 mars 2019: the detail says it and the 2019 récap counts it", async ({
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
    await expect(finish(page, "other")).toHaveAttribute("aria-pressed", "true");

    await expectNotThisWeek(page, title);
    await expectInRecapYear(page, 2019, title);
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
  test("an old film « Je ne sais plus » is in Vus, not in Ta semaine nor the récap", async ({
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

    await expectNotThisWeek(page, title);
  });

  test("« Une autre date » dates the film: detail, then the 2019 récap", async ({ page }) => {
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

    await expectNotThisWeek(page, title);
    await expectInRecapYear(page, 2019, title);
  });
});
