import { expect, test, type Page } from "@playwright/test";

import { periodHolding, resolvePeriodBounds } from "../../src/application/recap/period";
import type { RecapPeriodGranularity } from "../../src/domain/recap";
import { signIn, t } from "./list-helpers";
import { signInWithWorker } from "./pages-from-device-helpers";
import {
  buildItem,
  buildSouvenir,
  parisDateKey,
  seedLocal,
  waitForTodayReady,
} from "./today-helpers";

/**
 * 027 US4: the old links open the Fil de vie on the right period, online and offline (SC-005),
 * « Ta semaine » leads there, and nothing leads to the Récap any more (FR-003, FR-004).
 */

test.use({ viewport: { width: 390, height: 844 } });

/** A link, and the label of the period it opens; `current`: the one holding today. */
type OldLink = { url: string; label: string | { current: RecapPeriodGranularity } };

const THIS_WEEK = { current: "week" } as const;

/** SC-005's fixed list. */
const LINKS: readonly OldLink[] = [
  { url: "/recap", label: THIS_WEEK },
  { url: "/recap?period=day", label: { current: "day" } },
  { url: "/recap?period=week", label: THIS_WEEK },
  { url: "/recap?period=month", label: { current: "month" } },
  { url: "/recap?period=year", label: { current: "year" } },
  { url: "/recap?period=day&date=2026-03-12", label: "12 mars 2026" },
  { url: "/recap?period=week&date=2026-03-12", label: "Semaine du 9 mars 2026" },
  { url: "/recap?period=month&date=2026-11-15", label: "Novembre 2026" },
  { url: "/recap?period=year&date=2025-06-15", label: "Année 2025" },
  // An impossible day, a future period.
  { url: "/recap?period=month&date=2026-02-31", label: THIS_WEEK },
  { url: "/recap?period=month&date=2999-01-01", label: THIS_WEEK },
  { url: "/souvenirs?month=2026-03", label: "Mars 2026" },
  { url: "/souvenirs?month=2999-01", label: THIS_WEEK },
  { url: "/souvenirs?period=month&date=2026-11-30", label: "Novembre 2026" },
];

const periodLabel = (page: Page) => page.getByTestId("timeline-period-label");

const expectedLabel = (label: OldLink["label"]): string =>
  typeof label === "string"
    ? label
    : resolvePeriodBounds(periodHolding(parisDateKey(), label.current)).labelFr;

/** An account with something in its thread: a new one shows no period. */
const seedOneSouvenir = (page: Page) =>
  seedLocal(page, { souvenirs: [buildSouvenir("Carnaval de Nantes", "2026-03-08")] });

async function expectEveryLinkOpens(page: Page): Promise<void> {
  for (const { url, label } of LINKS) {
    await page.goto(url);
    await expect(periodLabel(page), url).toHaveText(expectedLabel(label));
    const { pathname, search } = new URL(page.url());
    expect(pathname + search, url).toBe(url.replace(/^\/recap/, "/souvenirs"));
  }
}

test("every old link opens its period on the Fil de vie", async ({ page }) => {
  await signIn(page);
  await waitForTodayReady(page);
  await seedOneSouvenir(page);
  await expectEveryLinkOpens(page);
});

test("every old link opens its period offline, on a device that never opened one", async ({
  page,
  context,
}) => {
  await signInWithWorker(page);
  await seedOneSouvenir(page);
  await context.setOffline(true);
  try {
    await expectEveryLinkOpens(page);
  } finally {
    await context.setOffline(false);
  }
});

test("the back button skips /recap, and Souvenirs is the lit slot", async ({ page }) => {
  await signIn(page);
  await waitForTodayReady(page);
  await seedOneSouvenir(page);
  await page.goto("/library");
  await page.goto("/recap?period=month&date=2026-11-15");
  await expect(periodLabel(page)).toHaveText("Novembre 2026");
  await expect(page).toHaveURL(/\/souvenirs\?period=month&date=2026-11-15$/);
  await expect(page.getByTestId("nav-slot-souvenirs")).toHaveAttribute("aria-current", "page");

  await page.goBack();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole("heading", { level: 1, name: t("library.title") })).toBeVisible();
  await page.goForward();
  await expect(periodLabel(page)).toHaveText("Novembre 2026");
});

test("« Ta semaine » opens the Fil de vie on this week", async ({ page }) => {
  await signIn(page);
  await waitForTodayReady(page);
  const film = buildItem({
    type: "movie",
    title: "Perfect Days",
    status: "watched",
    mediaKind: "film",
    watchedAt: parisDateKey(),
  });
  await seedLocal(page, { items: [film] });
  await page.reload();
  const week = page.getByTestId("today-week");
  await expect(week).toContainText("1 film vu");
  await expect(week).toHaveAccessibleName(/Voir ta semaine dans le fil de vie$/);

  await week.click();
  await expect(page).toHaveURL(/\/souvenirs$/);
  await expect(periodLabel(page)).toHaveText(expectedLabel(THIS_WEEK));
  await expect(page.locator('[data-testid="timeline-summary-part"][data-kind="movie"]')).toHaveText(
    "1 film vu",
  );
  await expect(page.getByTestId("timeline-entry").filter({ hasText: "Perfect Days" })).toHaveCount(
    1,
  );
});

test("« Regarder en arrière » has two tiles, and no link says « Récap »", async ({ page }) => {
  await signIn(page);
  await page.goto("/souvenirs");
  const tiles = page.getByRole("region", { name: t("lookBack.title") }).getByRole("link");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toHaveAccessibleName(t("lookBack.booksInsights"));
  await expect(tiles.nth(1)).toHaveAccessibleName(t("lookBack.moviesInsights"));
  await expect(page.getByRole("link", { name: /récap/i })).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 800 });
  const sidebar = page.getByRole("complementary", { name: t("nav.sidebar") });
  await expect(
    sidebar.getByRole("link", { name: t("lookBack.booksInsights"), exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /récap/i })).toHaveCount(0);
  await expect(page.locator('a[href^="/recap"]')).toHaveCount(0);
});
