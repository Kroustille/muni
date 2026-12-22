import { expect, test, type Page } from "@playwright/test";

import { signIn, t } from "./list-helpers";
import {
  expectLitDays,
  expectNoBlame,
  pushBooks,
  pushReadingDays,
  seedBook,
  stampOn,
  SYNC_WITHIN_MS,
} from "./reading-days-seed";

/**
 * 026 US3 (T2637): the reading days where the owner looks back. « Ta semaine » counts days, the
 * Fil de vie shows one slim line per book, a finished book is told once, and the goals and
 * « livres lus » do not move.
 */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

/** A Sunday, so the whole week is behind. */
const TODAY = "2026-12-20";

const finished = (day: string) =>
  seedBook(
    { title: "L'Anomalie", status: "read", finishedOn: day, pageCount: 330 },
    { status: stampOn(day), read: stampOn(day), finishedOn: stampOn(day) },
  );

const week = (page: Page) => page.getByTestId("today-week");
const day = (page: Page, date: string) =>
  page.locator(`[data-testid=timeline-day][data-date="${date}"]`);
const entriesOf = (page: Page, date: string) => day(page, date).getByTestId("timeline-entry");
const kindsOf = (page: Page, date: string) =>
  day(page, date).getByTestId("timeline-entry-kind").allTextContents();

async function signInOnSunday(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(`${TODAY}T17:00:00.000Z`) });
  await signIn(page);
}

test("US3: days in « Ta semaine », slim lines in the thread, one « Livre terminé », no figure moved", async ({
  page,
}) => {
  await signInOnSunday(page);
  const rose = seedBook({ title: "Le Nom de la rose", status: "reading", pageCount: 600 });
  const dune = seedBook({ title: "Dune", status: "reading" });
  const anomalie = finished("2026-12-17");
  await pushBooks(page, [rose, dune, anomalie]);

  // The year's goal and « Livres lus » with the finished book alone.
  await page.goto("/books/insights");
  await expectLitDays(page, ["2026-12-17"]);
  const goal = page.getByTestId("goal-card").filter({ hasText: "12 livres en 2026" });
  const target = page.getByLabel(t("books.insights.goal.target"));
  await target.fill("12");
  await page.getByRole("button", { name: t("action.save") }).click();
  // Once saved, the line keeps the saved goal whatever is typed next: the write has landed.
  await target.fill("13");
  await expect(page.getByText("1 / 12", { exact: true })).toBeVisible();
  const figures = async () => {
    await page.goto("/books/insights");
    await expect(page.getByText("1 / 12", { exact: true })).toBeVisible({
      timeout: SYNC_WITHIN_MS,
    });
    await expect(page.getByTestId("year-in-review")).toContainText("Livres lus : 1");
    const byMonth = await page.getByTestId("book-stats").innerText();
    await page.goto("/progression");
    await expect(goal.getByTestId("goal-card-progress")).toHaveText(
      t("progression.goals.progress").replace("{count}", "1").replace("{target}", "12"),
    );
    return byMonth;
  };
  const before = await figures();

  // Five days this week, two books on Wednesday, and the finished book on its finish day too.
  await pushReadingDays(page, [
    { bookId: rose.id, day: "2026-12-06", page: 80 },
    { bookId: rose.id, day: "2026-12-14" },
    { bookId: rose.id, day: "2026-12-15", page: 190 },
    { bookId: rose.id, day: "2026-12-16", page: 212 },
    { bookId: rose.id, day: "2026-12-17" },
    { bookId: dune.id, day: "2026-12-16" },
    { bookId: dune.id, day: "2026-12-18", page: 30 },
    { bookId: anomalie.id, day: "2026-12-17", page: 330 },
  ]);

  await page.goto("/");
  await expect(week(page)).toContainText("1 livre terminé et 5 jours de lecture", {
    timeout: SYNC_WITHIN_MS,
  });
  await expect(week(page).locator("strong")).toHaveText(["1 livre", "5 jours"]);
  await expectNoBlame(page);

  await page.goto("/souvenirs");
  const slim = t("memories.timeline.kind.reading");
  await expect(entriesOf(page, "2026-12-16")).toHaveCount(2);
  // Whole lines, page included, without a cover or a sentence.
  await expect(entriesOf(page, "2026-12-16").filter({ hasText: "Le Nom de la rose" })).toHaveText(
    /^Lecture\s*·\s*Le Nom de la rose\s*·\s*p\. 212$/,
  );
  await expect(entriesOf(page, "2026-12-16").filter({ hasText: "Dune" })).toHaveText(
    /^Lecture\s*·\s*Dune$/,
  );

  // Finished on Thursday: told once, before the evening's other reading.
  await expect(entriesOf(page, "2026-12-17").filter({ hasText: "L'Anomalie" })).toHaveCount(1);
  const thursday = await kindsOf(page, "2026-12-17");
  expect(thursday).toContain(t("memories.timeline.kind.book"));
  expect(thursday.filter((kind) => kind === slim)).toHaveLength(1);
  expect(thursday.at(-1)).toBe(slim);
  await expectNoBlame(page);

  // Under « Livres », and only there.
  await page.getByTestId("timeline-filter-book").click();
  await expect(entriesOf(page, "2026-12-16")).toHaveCount(2);
  await page.getByTestId("timeline-filter-book").click();
  await page.getByTestId("timeline-filter-souvenirs").click();
  await expect(page.getByTestId("timeline-entry").filter({ hasText: "Dune" })).toHaveCount(0);
  await page.getByTestId("timeline-filter-all").click();

  await entriesOf(page, "2026-12-16")
    .filter({ hasText: "Le Nom de la rose" })
    .getByTestId("timeline-entry-link")
    .click();
  await expect(page).toHaveURL(new RegExp(`/items/${rose.id}`));

  expect(await figures()).toBe(before);
  await page.goto("/books/insights");
  await expectLitDays(page, [
    "2026-12-06",
    "2026-12-14",
    "2026-12-15",
    "2026-12-16",
    "2026-12-17",
    "2026-12-18",
  ]);
  await expect(page.getByTestId("year-in-review")).toContainText("Plus longue série : 5 jours");
  await expectNoBlame(page);
});

test("FR-016: a week with only a finish day says « 1 livre terminé », no day of reading", async ({
  page,
}) => {
  await signInOnSunday(page);
  const book = finished("2026-12-17");
  await pushBooks(page, [book]);
  await pushReadingDays(page, [{ bookId: book.id, day: "2026-12-17", page: 330 }]);
  await page.goto("/");
  await expect(week(page)).toContainText("1 livre terminé", { timeout: SYNC_WITHIN_MS });
  // The day is on the device by now, and still adds nothing.
  await page.goto("/books/insights");
  await expectLitDays(page, ["2026-12-17"]);
  await page.goto("/");
  await expect(week(page)).toContainText("1 livre terminé");
  await expect(week(page)).not.toContainText("lecture");
  await expectNoBlame(page);
});
