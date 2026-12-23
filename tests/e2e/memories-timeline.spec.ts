import { expect, test, type Page } from "@playwright/test";

import { addItem, openItem, openList, selectors, signIn, t } from "./list-helpers";

/**
 * 015 US2 (T1536): the Fil de vie mixes souvenirs and what Muni already knows, newest first,
 * remembers its filter on the device, jumps to a month from the period (027), and is derived — a book marked unread
 * leaves it. Writes are local; routes only change once the write has landed (015 e2e rules).
 */

const entries = (page: Page) => page.getByTestId("timeline-entry");
const entry = (page: Page, title: string) => entries(page).filter({ hasText: title });
const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

/** A calendar day `daysAgo` before today in Paris (the souvenir time zone), as YYYY-MM-DD. */
async function parisDay(page: Page, daysAgo: number): Promise<string> {
  return page.evaluate((offset) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const [y, m, d] = today.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! - offset)).toISOString().slice(0, 10);
  }, daysAgo);
}

async function addSouvenir(page: Page, title: string, date: string, body: string): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await souvenirSheet(page).getByLabel(t("memories.field.date")).fill(date);
  await souvenirSheet(page).getByLabel(t("memories.field.body")).fill(body);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
  await expect(page.getByTestId("souvenir-card").filter({ hasText: title })).toBeVisible();
}

async function setBookStatus(page: Page, status: string): Promise<void> {
  await page.getByTestId("detail-status").getByRole("tab", { name: status }).click();
  await expect(page.getByTestId("detail-status-chip")).toContainText(status.split(" ")[0]!);
}

async function openTimeline(page: Page, path = "/souvenirs"): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId("timeline-filters")).toBeVisible();
}

test("Fil de vie: souvenirs and finished books in order, filter remembered, month jump, derived", async ({
  page,
}) => {
  await signInReady(page);
  await page.goto("/souvenirs");
  await expect(page.getByTestId("memories-timeline-empty")).toHaveText(
    t("memories.timeline.empty"),
  );

  // A book finished today, a souvenir from about six weeks ago (an earlier month).
  const book = "L'Anomalie";
  await openList(page, "books");
  await addItem(page, "book", book);
  await openItem(page, book);
  await setBookStatus(page, selectors.statusRead);

  const souvenir = "Concert au Zénith";
  const souvenirDay = await parisDay(page, 40);
  await addSouvenir(page, souvenir, souvenirDay, "On a chanté à tue-tête.");

  // Newest first: today the two réalisations they earned (015 US5) then the book, then the
  // souvenir, loaded by scrolling.
  const firstBook = t("progression.achievement.rule.books_read_one");
  const firstSouvenir = t("progression.achievement.rule.souvenirs_added_one");
  await openTimeline(page);
  // « Statut modifié · Annuler » came along: what the book earned shows once it is gone (028).
  await expect(entries(page)).toHaveCount(4, { timeout: 10_000 });
  await expect(entries(page).nth(0)).toContainText(firstBook);
  await expect(entries(page).nth(1)).toContainText(firstSouvenir);
  await expect(entries(page).nth(0).getByTestId("timeline-entry-kind")).toHaveText(
    t("memories.timeline.kind.achievement"),
  );
  await expect(entries(page).nth(2)).toContainText(book);
  await expect(entries(page).nth(2).getByTestId("timeline-entry-kind")).toHaveText(
    t("memories.timeline.kind.book"),
  );
  await expect(entries(page).nth(3)).toContainText(souvenir);
  await expect(entry(page, souvenir).getByTestId("timeline-souvenir-body")).toHaveText(
    "On a chanté à tue-tête.",
  );
  await expect(
    page.locator(`[data-testid=timeline-day][data-date="${souvenirDay}"]`),
  ).toBeVisible();
  await expect(page.getByTestId("timeline-start")).toBeVisible();

  // Souvenirs only, remembered after a reload.
  await page.getByTestId("timeline-filter-souvenirs").click();
  await expect(page.getByTestId("timeline-filter-souvenirs")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(entry(page, book)).toHaveCount(0);
  await expect(entry(page, souvenir)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("timeline-filter-souvenirs")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(entry(page, souvenir)).toBeVisible();
  await expect(entry(page, book)).toHaveCount(0);
  await page.getByTestId("timeline-filter-all").click();
  await expect(entry(page, book)).toBeVisible();

  // Jump to the souvenir's month, then back to today.
  const month = souvenirDay.slice(0, 7);
  await page.getByTestId("timeline-period-label").click();
  const sheet = page.getByTestId("timeline-jump-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId(`timeline-jump-year-${month.slice(0, 4)}`).click();
  await sheet.getByTestId(`timeline-jump-month-${month}`).click();
  await expect(page).toHaveURL(new RegExp(`/souvenirs\\?period=month&date=${month}-\\d\\d$`));
  await expect(page.getByTestId("timeline-month").first()).toHaveAttribute("data-month", month);
  await expect(entry(page, souvenir)).toBeVisible();
  await expect(entry(page, book)).toHaveCount(0);
  await page.getByTestId("timeline-back-to-today").click();
  await expect(page).toHaveURL(/\/souvenirs$/);
  await expect(entry(page, book)).toBeVisible();

  // An entry opens its source; marking the book unread removes its line (its réalisation stays:
  // réalisations are never taken away, 015 FR-021).
  await entry(page, book).getByTestId("timeline-entry-link").click();
  await expect(page).toHaveURL(/\/items\//);
  await setBookStatus(page, selectors.statusReading);
  await openTimeline(page);
  await expect(entry(page, souvenir)).toBeVisible();
  await expect(entry(page, book)).toHaveCount(0);
  await expect(entry(page, firstBook)).toBeVisible();
  await expect(entries(page)).toHaveCount(3);
});
