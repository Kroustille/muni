import { expect, test, type Page } from "@playwright/test";

import {
  MIXED_MONTH,
  MIXED_MONTH_LINES,
  openLife,
  seedLife,
  seedMixedMonth,
  showWholeThread,
  souvenir,
} from "./fil-de-vie-helpers";
import { PHONE, signInReady } from "./ideas-helpers";
import { t } from "./list-helpers";

/**
 * 027 US2-4, US3-1 (T2729): what a period held, said in one line whose counts filter the thread,
 * « Moments forts » and the composition line. All the old récap showed is still there (SC-006).
 */
test.use({ viewport: PHONE });

const MONTH = `?period=month&date=${MIXED_MONTH}-31`;

const parts = (page: Page) => page.getByTestId("timeline-summary-part");
const part = (page: Page, kind: string) =>
  page.locator(`[data-testid=timeline-summary-part][data-kind=${kind}]`);
const entries = (page: Page) => page.getByTestId("timeline-entry");

const MARCH = [
  "2 souvenirs",
  "2 films vus",
  "3 épisodes vus",
  "1 livre terminé",
  "4 jours de lecture",
  "2 séances de sport",
  "2 recettes cuisinées",
];

test("FR-016: the month, the year and one day, in one line", async ({ page }) => {
  await signInReady(page);
  await seedMixedMonth(page);
  await openLife(page, MONTH);
  const month = await parts(page).allTextContents();
  expect(month.slice(0, MARCH.length)).toEqual(MARCH);
  expect(month.at(-2)).toBe("3 jours de code, 2 idées réalisées");
  expect(month.at(-1)).toBe("2 idées notées, 2 réalisées");
  // Nothing compared, no best nor empty day (FR-019).
  await expect(page.getByTestId("timeline-summary")).not.toContainText(
    /meilleur|plus que|record/iu,
  );

  await openLife(page, `?period=day&date=${MIXED_MONTH}-10`);
  await expect(parts(page)).toHaveText(["1 projet avancé, 1 idée réalisée"]);

  // The year holds February's idea too.
  await openLife(page, `?period=year&date=${MIXED_MONTH.slice(0, 4)}-12-31`);
  await expect(part(page, "souvenirs")).toHaveText("2 souvenirs");
  await expect(part(page, "ideas")).toHaveText("3 idées notées, 2 réalisées");
});

test("US2-4: « 2 films vus » filters the thread, and a second tap shows everything", async ({
  page,
}) => {
  await signInReady(page);
  await seedMixedMonth(page);
  await openLife(page, MONTH);
  const all = await entries(page).count();
  await part(page, "movie").click();
  await expect(part(page, "movie")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("timeline-filter-movie")).toHaveAttribute("aria-pressed", "true");
  // Two films and three episodes.
  await expect(entries(page)).toHaveCount(5);
  await expect(page.getByTestId("timeline-hidden")).toContainText(
    `${all - 5} moments masqués par le filtre`,
  );
  await part(page, "movie").click();
  await expect(part(page, "movie")).toHaveAttribute("aria-pressed", "false");
  await expect(entries(page)).toHaveCount(all);

  await part(page, "souvenirs").click();
  await expect(entries(page)).toHaveCount(2);
  await page
    .getByTestId("timeline-hidden")
    .getByRole("button", { name: t("memories.timeline.filter.showAll") })
    .click();
  await expect(page.getByTestId("timeline-hidden")).toHaveCount(0);
  await expect(entries(page)).toHaveCount(all);
});

test("FR-017: « Moments forts » of a month and a year, the composition line folded", async ({
  page,
}) => {
  await signInReady(page);
  await seedMixedMonth(page);
  await seedLife(page, {
    souvenirs: ["Un", "Deux", "Trois"].map((name) => souvenir(name, `${MIXED_MONTH}-30`)),
  });
  await openLife(page, MONTH);
  const rows = page.getByTestId("timeline-highlight");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("Carnaval de Nantes");
  // Seven moments: five souvenirs, the réalisation and the goal.
  await expect(page.getByTestId("timeline-highlights-more")).toHaveText("et 2 autres dans le fil");

  const composition = page.getByTestId("timeline-composition");
  await expect(composition).toContainText(/^Composition : 2 séances · 2\sh\s30/u);
  await expect(page.getByTestId("timeline-composition-stages")).toBeHidden();
  await composition.locator("summary").click();
  await expect(page.getByTestId("timeline-composition-stages")).toBeVisible();
  await expect(page.getByTestId("timeline-composition-outcomes")).toContainText("Nuit claire");

  await rows.first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Carnaval de Nantes");
  await page.goBack();
  await page.getByTestId("timeline-period-granularity").selectOption("year");
  await expect(rows).toHaveCount(5);
  await page.getByTestId("timeline-period-granularity").selectOption("week");
  await expect(page.getByTestId("timeline-highlights")).toHaveCount(0);
});

test("SC-006: every line the récap listed is in the summary or in the thread", async ({ page }) => {
  await signInReady(page);
  await seedMixedMonth(page);
  await openLife(page, MONTH);
  await showWholeThread(page);
  // The day of code that its idea alone holds is told by that idea, its project named.
  const left = await entries(page).allInnerTexts();
  const missing = MIXED_MONTH_LINES.filter((title) => {
    const at = left.findIndex((line) => line.includes(title));
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
  expect(missing).toEqual([]);
});
