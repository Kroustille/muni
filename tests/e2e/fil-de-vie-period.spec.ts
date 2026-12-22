import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { buildAchievement } from "../unit/memories-growth/fixtures";
import {
  film,
  openLife,
  pullSouvenir,
  recipe,
  seedLife,
  showWholeThread,
  signInAt,
  souvenir,
} from "./fil-de-vie-helpers";
import { PHONE, SYNC_WITHIN_MS } from "./ideas-helpers";
import { t } from "./list-helpers";

/**
 * 027 US2 (T2728): the thread starts at the chosen period and goes on into the past; the period
 * lives in the URL; nothing moves what the owner reads.
 */
test.use({ viewport: PHONE });

/** A Wednesday: its week starts on 14 December. */
const NOW = "2026-12-16T11:00:00.000Z";

const bar = (page: Page) => page.getByTestId("timeline-period");
const label = (page: Page) => page.getByTestId("timeline-period-label");
const prev = (page: Page) => page.getByTestId("timeline-period-prev");
const next = (page: Page) => page.getByTestId("timeline-period-next");
const granularity = (page: Page) => page.getByTestId("timeline-period-granularity");
const days = (page: Page) => page.getByTestId("timeline-day");
const backToToday = (page: Page) => page.getByTestId("timeline-back-to-today");
const calmLine = (page: Page) => page.getByTestId("timeline-summary-empty");

/** The thread starts on `day`, and shows no later one. */
async function expectStartsOn(page: Page, day: string): Promise<void> {
  await expect(days(page).first()).toHaveAttribute("data-date", day);
  const shown = await days(page).evaluateAll((all) => all.map((d) => d.getAttribute("data-date")!));
  expect(shown).toEqual([...shown].sort().reverse());
}

/** Three months of history, and the end of 2025. */
async function openHistory(page: Page, query = ""): Promise<void> {
  await signInAt(page, NOW);
  await seedLife(page, {
    souvenirs: [
      souvenir("Dîner chez Zoé", "2026-12-16"),
      souvenir("Marché de Noël", "2026-12-05"),
      souvenir("Concert au Zénith", "2026-11-28"),
      souvenir("Week-end à Nantes", "2026-10-17"),
      souvenir("Réveillon", "2025-12-31"),
      souvenir("Rentrée", "2025-09-01"),
    ],
    items: [film("Perfect Days", "2026-12-14"), recipe("Tarte tatin", ["2026-11-10"])],
    achievements: [
      buildAchievement({
        id: randomUUID(),
        origin: "manual",
        ruleId: null,
        ruleVersion: null,
        threshold: null,
        title: "Premier 10 km",
        earnedOn: "2026-12-10",
      }),
    ],
  });
  await openLife(page, query);
}

test("US2-1, US2-2: this week first, then ◀ in each granularity", async ({ page }) => {
  await openHistory(page);
  await expect(page).toHaveURL(/\/souvenirs$/u);
  await expect(label(page)).toHaveText("Semaine du 14 décembre 2026");
  await expectStartsOn(page, "2026-12-16");
  await expect(next(page)).toHaveAttribute("aria-disabled", "true");
  await expect(backToToday(page)).toHaveCount(0);

  // A week that holds only a réalisation says nothing, rather than « rien de particulier » (D13).
  await prev(page).click();
  await expect(label(page)).toHaveText("Semaine du 7 décembre 2026");
  await expectStartsOn(page, "2026-12-10");
  await expect(calmLine(page)).toHaveCount(0);
  await expect(page.getByTestId("timeline-earlier")).toHaveText(t("memories.timeline.earlier"));
  await expect(next(page)).toHaveAttribute("aria-disabled", "false");

  // US2-5: a week with nothing shows the calm line, then what came before.
  for (let week = 0; week < 3; week += 1) await prev(page).click();
  await expect(label(page)).toHaveText("Semaine du 16 novembre 2026");
  await expect(calmLine(page)).toHaveText(t("recap.empty"));
  await expectStartsOn(page, "2026-11-10");
  await expect(page.getByTestId("timeline-earlier")).toHaveCount(1);

  await backToToday(page).click();
  await expect(page).toHaveURL(/\/souvenirs$/u);
  await expectStartsOn(page, "2026-12-16");

  for (const [choice, before, first] of [
    ["day", "15 décembre 2026", "2026-12-14"],
    ["month", "Novembre 2026", "2026-11-28"],
    ["year", "Année 2025", "2025-12-31"],
  ] as const) {
    await granularity(page).selectOption(choice);
    await expect(next(page)).toHaveAttribute("aria-disabled", "true");
    await prev(page).click();
    await expect(label(page)).toHaveText(before);
    await expectStartsOn(page, first);
    await next(page).click();
    await expectStartsOn(page, "2026-12-16");
    await expect(backToToday(page)).toHaveCount(0);
  }
});

test("US2-3, FR-013: a year becomes its December; the label opens « Aller à… »; months follow", async ({
  page,
}) => {
  await openHistory(page, "?period=year&date=2025-12-31");
  await expect(label(page)).toHaveText("Année 2025");
  await granularity(page).selectOption("month");
  await expect(label(page)).toHaveText("Décembre 2025");
  await expect(page).toHaveURL(/\?period=month&date=2025-12-31$/u);

  await label(page).click();
  const sheet = page.getByTestId("timeline-jump-sheet");
  await sheet.getByTestId("timeline-jump-year-2026").click();
  await sheet.getByTestId("timeline-jump-month-2026-10").click();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\?period=month&date=2026-10-31$/u);
  await expectStartsOn(page, "2026-10-17");
  await showWholeThread(page);
  await expect(days(page).last()).toHaveAttribute("data-date", "2025-09-01");
});

test("US2-6, FR-015: back, forward, reload and an entry opened then left keep the period", async ({
  page,
}) => {
  await openHistory(page);
  await granularity(page).selectOption("month");
  await prev(page).click();
  await expect(label(page)).toHaveText("Novembre 2026");
  await prev(page).click();
  await expect(label(page)).toHaveText("Octobre 2026");
  await page.goBack();
  await expect(label(page)).toHaveText("Novembre 2026");
  await expectStartsOn(page, "2026-11-28");
  await page.goForward();
  await expect(label(page)).toHaveText("Octobre 2026");
  await page.reload();
  await expect(label(page)).toHaveText("Octobre 2026");
  await days(page).first().getByTestId("timeline-entry-link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Week-end à Nantes");
  await page.goBack();
  await expect(label(page)).toHaveText("Octobre 2026");
  await expectStartsOn(page, "2026-10-17");
});

test("FR-026: a change is said, and the focus stays", async ({ page }) => {
  await openHistory(page);
  const said = bar(page).getByRole("status");
  await expect(said).toBeEmpty();
  await prev(page).focus();
  await page.keyboard.press("Enter");
  await expect(said).toHaveText("Période : semaine du 7 décembre 2026");
  await expect(prev(page)).toBeFocused();
  // « Revenir à aujourd'hui » goes away once used: the focus stays with the period.
  await backToToday(page).focus();
  await page.keyboard.press("Enter");
  await expect(said).toHaveText("Période : semaine du 14 décembre 2026");
  await expect(backToToday(page)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(granularity(page)).toBeFocused();
});

/** Forty days of souvenirs, and the oldest months loaded: the owner reads 1 November. */
async function readOldDay(page: Page, now: string) {
  await signInAt(page, now);
  const souvenirs = Array.from({ length: 40 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 13 - index)).toISOString().slice(0, 10);
    return souvenir(`Un moment du ${date}`, date);
  });
  await seedLife(page, { souvenirs });
  await openLife(page);
  await showWholeThread(page);
  const read = page.locator('[data-testid=timeline-day][data-date="2026-11-20"]');
  await read.evaluate((day) => day.scrollIntoView({ block: "center" }));
  const top = async () => Math.round((await read.boundingBox())!.y);
  return { top, before: await top() };
}

test("a souvenir pulled while an older day is read doesn't move it", async ({ page }) => {
  const { top, before } = await readOldDay(page, NOW);
  await pullSouvenir(page, souvenir("Arrivé d'un autre appareil", "2026-12-15"));
  await expect(
    page.getByTestId("timeline-entry").filter({ hasText: "Arrivé d'un autre appareil" }),
  ).toHaveCount(1, { timeout: SYNC_WITHIN_MS });
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
  await expect(
    page.locator('[data-testid=timeline-square][data-date="2026-12-15"]'),
  ).toHaveAttribute("data-count", "1");
});

test("midnight from Sunday to Monday doesn't move it either", async ({ page }) => {
  // 23 h 50 in Paris on Sunday 13 December: a new week starts in ten minutes.
  const { top, before } = await readOldDay(page, "2026-12-13T22:50:00.000Z");
  await expect(bar(page)).toHaveAttribute("data-start", "2026-12-07");
  await page.clock.runFor("12:00");
  await expect(bar(page)).toHaveAttribute("data-start", "2026-12-14");
  await expect(page.locator('[data-testid=timeline-square][data-date="2026-12-14"]')).toHaveCount(
    1,
  );
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});
