import { expect, test, type Page } from "@playwright/test";

import { selectors, signIn, t } from "./list-helpers";
import {
  currentStreakLine,
  expectLitDays,
  expectNoBlame,
  pushBooks,
  pushReadingDays,
  seedBook,
  stampOn,
  SYNC_WITHIN_MS,
} from "./reading-days-seed";

/**
 * 026 US4 (T2638): nothing from before is lost. Books carrying only item stamps, as builds before
 * 026 left them, light every day the old rule told; a later change erases none; an older build's
 * page change counts until its day is removed. The device that updates in place is covered by
 * T2622: an e2e cannot run the previous build.
 */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

/** A Sunday late in the year, so every seeded day is in the grid whenever the test runs. */
const TODAY = "2026-12-20";
const NOW = `${TODAY}T17:00:00.000Z`;

async function signInOnSunday(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(NOW) });
  await signIn(page);
}

const line = (page: Page, title: string) =>
  page.getByTestId("timeline-entry").filter({ hasText: title });

test("US4-1, US4-2: every day of the old rule stays, whatever changes next", async ({ page }) => {
  await signInOnSunday(page);
  const paged = seedBook(
    { title: "Le Nom de la rose", status: "reading", pagesRead: 212, pageCount: 600 },
    { status: stampOn("2026-11-02"), pagesRead: stampOn("2026-11-20") },
  );
  const started = seedBook({ title: "Dune", status: "reading" }, { status: stampOn("2026-11-25") });
  const paused = seedBook(
    { title: "Ulysse", status: "paused" },
    { status: stampOn("2026-10-08"), pagesRead: stampOn("2026-10-08") },
  );
  const read = seedBook(
    { title: "L'Anomalie", status: "read" },
    { status: stampOn("2026-09-14"), read: stampOn("2026-09-14") },
  );
  await pushBooks(page, [paged, started, paused, read]);

  // Opened once: the page follows the sync by itself.
  const past = ["2026-09-14", "2026-10-08", "2026-11-02", "2026-11-20", "2026-11-25"];
  await page.goto("/books/insights");
  await expectLitDays(page, past);
  await expect(currentStreakLine(page)).toHaveCount(0);
  await expectNoBlame(page);

  // « En pause » was no reading: it has no line in the thread, the others do.
  await page.goto("/souvenirs?month=2026-11");
  await expect(line(page, "Dune")).toBeVisible();
  await expect(line(page, "Le Nom de la rose")).toHaveCount(2);
  await page.goto("/souvenirs?month=2026-10");
  await expect(page.getByTestId("timeline-filters")).toBeVisible();
  await expect(line(page, "L'Anomalie")).toBeVisible();
  await expect(line(page, "Ulysse")).toHaveCount(0);

  // A page changed today replaces the old stamp: both days stay.
  await page.goto(`/items/${paged.id}`);
  await page
    .getByTestId("detail-pages")
    .getByRole("button", { name: t("detail.pages.more") })
    .click();
  await expect(page.getByTestId("detail-status-chip")).toContainText("213");
  await page.goto("/books/insights");
  await expectLitDays(page, [...past, TODAY]);
  await expect(currentStreakLine(page)).toHaveText(
    t("books.insights.streak_one").replace("{count}", "1"),
  );
});

test("US4-3: an older build's page change is a reading day, until it is removed", async ({
  page,
}) => {
  await signInOnSunday(page);
  const book = { title: "Middlemarch", status: "reading" as const, pageCount: 900 };
  const before = seedBook({ ...book, pagesRead: 40 }, { pagesRead: stampOn("2026-12-02") });
  await pushBooks(page, [before]);
  await page.goto("/books/insights");
  await expectLitDays(page, ["2026-12-02"]);

  // The iPad, still on the older build, only knows the item.
  const later = seedBook(
    { ...book, id: before.id, pagesRead: 95 },
    { pagesRead: stampOn("2026-12-10") },
  );
  await pushBooks(page, [later]);
  await page.reload();
  await expectLitDays(page, ["2026-12-02", "2026-12-10"]);

  // Removed after that change: its stamp, still on the book, brings nothing back.
  await pushReadingDays(page, [
    { bookId: before.id, day: "2026-12-10", removedAt: stampOn("2026-12-11") },
  ]);
  await page.reload();
  await expectLitDays(page, ["2026-12-02"]);
  await page.reload();
  await expectLitDays(page, ["2026-12-02"]);
  await page.goto("/souvenirs");
  await expect(line(page, "p. 40")).toBeVisible();
  await expect(line(page, "p. 95")).toHaveCount(0);
});

test("FR-021: « En pause » set today lights nothing", async ({ page }) => {
  await signInOnSunday(page);
  const book = seedBook({ title: "Dune", status: "reading" }, { status: stampOn("2026-12-01") });
  await pushBooks(page, [book]);
  await page.goto("/books/insights");
  await expectLitDays(page, ["2026-12-01"]);

  await page.goto(`/items/${book.id}`);
  const paused = t("status.paused");
  await page.getByTestId("detail-status").getByRole("tab", { name: paused }).click();
  await expect(page.getByTestId("detail-status-chip")).toContainText(paused);
  await page.goto("/books/insights");
  await expectLitDays(page, ["2026-12-01"]);
  // Still so once the change has gone through the server.
  await expect
    .poll(
      async () => {
        const pulled = await page.request.get("/api/sync/pull?limit=100");
        const { items } = (await pulled.json()) as { items: { id: string; status: string }[] };
        return items.find(({ id }) => id === book.id)?.status;
      },
      { timeout: SYNC_WITHIN_MS },
    )
    .toBe("paused");
  await page.reload();
  await expectLitDays(page, ["2026-12-01"]);
});

test("FR-024: « Série actuelle » counts up to yesterday, then leaves without a word", async ({
  page,
}) => {
  await signInOnSunday(page);
  const book = seedBook({ title: "Dune", status: "reading", pageCount: 600 });
  await pushBooks(page, [book]);
  const nights = ["2026-12-17", "2026-12-18", "2026-12-19"];
  await pushReadingDays(
    page,
    nights.map((day) => ({ bookId: book.id, day })),
  );

  const streak = (count: number) =>
    t(count < 2 ? "books.insights.streak_one" : "books.insights.streak_other").replace(
      "{count}",
      String(count),
    );
  await page.goto("/books/insights");
  await expectLitDays(page, nights);
  await expect(currentStreakLine(page)).toHaveText(streak(3));

  // Today marked elsewhere: the streak goes on.
  await pushReadingDays(page, [{ bookId: book.id, day: TODAY }]);
  await page.reload();
  await expectLitDays(page, [...nights, TODAY]);
  await expect(currentStreakLine(page)).toHaveText(streak(4));

  // Two days later without a mark, the line is gone and nothing says why.
  await page.clock.setSystemTime(new Date("2026-12-22T17:00:00.000Z"));
  await page.reload();
  await expectLitDays(page, [...nights, TODAY]);
  await expect(currentStreakLine(page)).toHaveCount(0);
  await expectNoBlame(page);
});
