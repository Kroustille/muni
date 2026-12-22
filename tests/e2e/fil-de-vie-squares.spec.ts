import { expect, test, type CDPSession, type Page } from "@playwright/test";

import { PHONE } from "./code-projects-helpers";
import {
  dayLineCounts,
  openLife,
  seedCountedDays,
  seedFiveYears,
  showWholeThread,
  squareCounts,
} from "./fil-de-vie-helpers";
import { signInReady } from "./ideas-helpers";
import { t } from "./list-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 027 US1 (T2727): the squares, one colour, deeper with more activities. Each one tells what the
 * thread shows for its day (SC-001), and « Voir ce jour » opens it in two taps (SC-002).
 */

const square = (page: Page, day: string) =>
  page.locator(`[data-testid=timeline-square][data-date="${day}"]`);
const caption = (page: Page) => page.getByTestId("timeline-squares-caption");
const longDay = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  })
    .format(new Date(`${day}T12:00:00Z`))
    .replace(/ 1 /u, " 1er ");

/** Every square's number is the counted lines of its day, `whole` thread shown. */
async function expectSquaresTellTheThread(page: Page, days: number): Promise<void> {
  const squares = await squareCounts(page);
  expect(Object.keys(squares)).toHaveLength(days);
  await showWholeThread(page);
  const lines = await dayLineCounts(page);
  const fromThread = Object.fromEntries(Object.keys(squares).map((day) => [day, lines[day] ?? 0]));
  expect(squares).toEqual(fromThread);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("US1-1: a day's shade follows its number; a réalisation and a goal darken nothing", async ({
    page,
  }) => {
    await signInReady(page);
    const { days, milestonesOnly } = await seedCountedDays(page);
    await openLife(page);
    for (const [count, shade] of [
      [0, 0],
      [1, 1],
      [2, 1],
      [4, 2],
      [8, 4],
    ] as const) {
      await expect(square(page, days[count]!)).toHaveAttribute("data-count", String(count));
      await expect(square(page, days[count]!)).toHaveAttribute("data-shade", String(shade));
    }
    await expect(square(page, milestonesOnly)).toHaveAttribute("data-shade", "0");
    await expect(page.getByTestId("timeline-squares-legend")).toContainText(/moins.*plus/u);
    await expectSquaresTellTheThread(page, 84);
    // Its two lines are in the thread all the same.
    await expect(
      page.locator(
        `[data-testid=timeline-day][data-date="${milestonesOnly}"] [data-counted=false]`,
      ),
    ).toHaveCount(2);
  });

  test("US1-2: the busiest day of a quiet time isn't the darkest", async ({ page }) => {
    await signInReady(page);
    const { days } = await seedCountedDays(page, [0, 1, 2]);
    await openLife(page);
    await expect(square(page, days[2]!)).toHaveAttribute("data-shade", "2");
    await expect(square(page, days[1]!)).toHaveAttribute("data-shade", "1");
  });

  test("US1-3, US1-4, SC-002: touch, slide, then « Voir ce jour »", async ({ page }) => {
    await signInReady(page);
    const { days } = await seedCountedDays(page);
    await openLife(page);
    const before = await page.getByTestId("timeline-period").boundingBox();

    // First tap: the day is named, nothing else moves.
    await square(page, days[8]!).tap();
    await expect(caption(page)).toContainText(`${longDay(days[8]!)} · 8 activités`);
    const open = page.getByTestId("timeline-squares-open");
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.getByTestId("timeline-period").boundingBox()).toEqual(before);
    await expect(page).toHaveURL(/\/souvenirs$/u);

    // A finger sliding along the weeks changes the day: two columns are two weeks.
    const cdp = await page.context().newCDPSession(page);
    const grid = (await page.getByTestId("timeline-squares").boundingBox())!;
    const from = (await square(page, days[8]!).boundingBox())!;
    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const step = from.width + 4;
    await drag(cdp, start, { x: start.x - 2 * step, y: start.y });
    const twoWeeksBefore = parisDateKey(daysFromToday(days[8]!) - 14);
    await expect(square(page, twoWeeksBefore)).toHaveAttribute("aria-selected", "true");
    await expect(caption(page)).toContainText(longDay(twoWeeksBefore));

    // Up or down, it scrolls the page and selects nothing.
    await drag(
      cdp,
      { x: grid.x + grid.width - 20, y: grid.y + grid.height - 10 },
      { x: grid.x + grid.width - 22, y: grid.y - 60 },
    );
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
    await expect(square(page, twoWeeksBefore)).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => window.scrollTo(0, 0));

    // Two taps: the day, then « Voir ce jour ». Its lines are on screen, first.
    await square(page, days[4]!).tap();
    await open.tap();
    await expect(page).toHaveURL(new RegExp(`/souvenirs\\?period=day&date=${days[4]}$`, "u"));
    const first = page.getByTestId("timeline-day").first();
    await expect(first).toHaveAttribute("data-date", days[4]!);
    await expect(first.locator("[data-counted=true]")).toHaveCount(4);
    await expect(page.getByTestId("timeline-period")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("timeline-summary")).toBeInViewport();
    await expect(page.getByTestId("timeline-squares")).not.toBeInViewport();
  });

  test("US1-5: one keyboard stop, arrows by day and by week, Enter opens", async ({ page }) => {
    await signInReady(page);
    const { days } = await seedCountedDays(page);
    await openLife(page);
    await expect(page.getByTestId("timeline-squares").locator('[tabindex="0"]')).toHaveCount(1);
    const today = parisDateKey();
    await square(page, today).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(square(page, parisDateKey(-7))).toBeFocused();
    expect(days[0]).toBe(parisDateKey(-7));
    for (let day = 0; day < 3; day += 1) await page.keyboard.press("ArrowUp");
    await expect(square(page, days[1]!)).toBeFocused();
    await expect(page.getByRole("gridcell", { selected: true })).toHaveAccessibleName(
      `${longDay(days[1]!)} ${days[1]!.slice(0, 4)} : 1 activité`,
    );
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`date=${days[1]}$`, "u"));
    await expect(page.getByTestId("timeline-day").first()).toHaveAttribute("data-date", days[1]!);
  });

  test("FR-010: neither the chips nor the period change the squares; a new period drops the day", async ({
    page,
  }) => {
    await signInReady(page);
    const { days } = await seedCountedDays(page);
    await openLife(page);
    const before = await squareCounts(page);
    await square(page, days[4]!).tap();
    await page.getByTestId("timeline-filter-movie").click();
    await expect(page.getByTestId("timeline-filter-movie")).toHaveAttribute("aria-pressed", "true");
    expect(await squareCounts(page)).toEqual(before);
    await expect(caption(page)).toContainText(longDay(days[4]!));
    await page.getByTestId("timeline-period-prev").click();
    await expect(page).toHaveURL(/period=week&date=/u);
    expect(await squareCounts(page)).toEqual(before);
    await expect(caption(page)).not.toContainText(t("memories.squares.open"));
  });
});

test("SC-001: on a computer, each of the last 365 days tells its lines", async ({ page }) => {
  // Five years of months to scroll through: about 25 s on a CI runner.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInReady(page);
  await seedFiveYears(page);
  await openLife(page);
  await expectSquaresTellTheThread(page, 365);
});

/** How many days `day` is from today, in Paris: 0 or less. */
function daysFromToday(day: string): number {
  return Math.round((Date.parse(day) - Date.parse(parisDateKey())) / 86_400_000);
}

/** One finger, as the phone sends it: the browser decides whether it scrolls. */
async function drag(
  cdp: CDPSession,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const touch = (type: "touchStart" | "touchMove", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] });
  await touch("touchStart", from.x, from.y);
  for (let step = 1; step <= 10; step += 1) {
    await touch(
      "touchMove",
      from.x + ((to.x - from.x) * step) / 10,
      from.y + ((to.y - from.y) * step) / 10,
    );
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
