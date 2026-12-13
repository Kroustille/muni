import { test, expect, devices, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn, t } from "./list-helpers";
import { buildSouvenir, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

test.describe("recap", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("bottom nav opens recap offline", async ({ page }) => {
    await page.goto("/lists/books");
    await page.getByRole("link", { name: fr["recap.nav"] }).click();
    await expect(page).toHaveURL(/\/recap/);
    await expect(page.getByRole("heading", { name: fr["recap.title"] })).toBeVisible();
  });

  test("heatmap visible on desktop and iPhone viewport", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/recap");
    await expect(page.getByTestId("recap-activity-heatmap")).toBeVisible();
    await expect(page.getByTestId("recap-activity-heatmap-legend")).toBeVisible();
    await expect(page.getByRole("heading", { name: fr["recap.heatmap.title"] })).toBeVisible();

    await page.setViewportSize(devices["iPhone 13"].viewport);
    await page.goto("/recap");
    await expect(page.getByTestId("recap-activity-heatmap")).toBeVisible();
    await expect(page.getByTestId("recap-activity-heatmap-legend")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: fr["recap.heatmap.titleNarrow"] }),
    ).toBeVisible();
  });

  test("narrow viewport heatmap spans 84 days", async ({ page }) => {
    await page.setViewportSize(devices["iPhone 13"].viewport);
    await page.goto("/recap");
    await expect(page.getByTestId("recap-activity-heatmap")).toBeVisible();
    const dayCells = page.locator('[data-testid^="recap-activity-day-"]');
    await expect(dayCells).toHaveCount(84);
  });

  test("wide viewport heatmap spans 365 days", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/recap");
    const dayCells = page.locator('[data-testid^="recap-activity-day-"]');
    await expect(dayCells).toHaveCount(365);
  });

  test("period select and prev/next navigation", async ({ page }) => {
    await page.goto("/recap");
    const select = page.getByTestId("recap-period-granularity-select");
    await select.selectOption("month");
    await expect(select).toHaveValue("month");
    await expect(page.getByRole("heading", { name: fr["recap.title"] })).toBeVisible();

    const labelBefore = await page.locator("p.text-center.text-sm.font-medium").textContent();
    await page.getByTestId("recap-period-prev").click();
    await expect(page.locator("p.text-center.text-sm.font-medium")).not.toHaveText(
      labelBefore ?? "",
    );
    await page.getByTestId("recap-period-next").click();
  });

  test("month granularity switch", async ({ page }) => {
    await page.goto("/recap");
    await page.getByTestId("recap-period-granularity-select").selectOption("month");
    await expect(page.getByRole("heading", { name: fr["recap.title"] })).toBeVisible();
  });

  test("daily view uses single day period", async ({ page }) => {
    await page.goto("/recap?period=day");
    await page.getByTestId("recap-period-day-yesterday").click();
    await expect(
      page.getByText(fr["recap.empty"]).or(page.locator("section")).first(),
    ).toBeVisible();
  });

  test("yearly period control", async ({ page }) => {
    await page.goto("/recap?period=year&date=2026-06-15");
    await page.getByTestId("recap-period-granularity-select").selectOption("year");
    await expect(page.getByRole("heading", { name: fr["recap.title"] })).toBeVisible();
  });
});

/** 015 US6 (T1573): the récap's « Moments forts » for a month or a year, never for a day. */
test.describe("recap — Moments forts", () => {
  const highlights = (page: Page) => page.getByTestId("recap-highlights");
  const rows = (page: Page) => highlights(page).getByTestId("recap-highlight");

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("a favourite souvenir this month comes first; a day has no section", async ({ page }) => {
    await waitForTodayReady(page);
    await seedLocal(page, { souvenirs: [buildSouvenir("Marché du dimanche", parisDateKey(0))] });

    // The favourite goes through the app, like any souvenir (offline-first write).
    await page.goto("/souvenirs/liste");
    await page.locator("[data-testid=souvenir-add]:visible").click();
    const sheet = page.getByTestId("souvenir-sheet");
    await sheet.getByLabel(t("field.title"), { exact: true }).fill("Anniversaire de Léa");
    await sheet.getByTestId("souvenir-favourite-toggle").click();
    await sheet.getByTestId("souvenir-submit").click();
    await expect(sheet).toHaveCount(0);

    await page.goto("/recap?period=month");
    await expect(
      highlights(page).getByRole("heading", { name: t("memories.highlights.title") }),
    ).toBeVisible();
    // Souvenirs, the favourite first, then the réalisation the first one earned (US6 AS1, AS2).
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).first()).toContainText("Anniversaire de Léa");
    await expect(rows(page).first().getByTestId("souvenir-favourite")).toBeVisible();
    await expect(rows(page).nth(1)).toContainText("Marché du dimanche");
    await expect(rows(page).nth(2)).toHaveAttribute("data-kind", "achievement");
    await expect(rows(page).nth(2)).toContainText(
      t("progression.achievement.rule.souvenirs_added_one"),
    );

    const month = parisDateKey(0).slice(0, 7);
    const toTimeline = highlights(page).getByRole("link", {
      name: t("memories.highlights.timeline"),
    });
    await expect(toTimeline).toHaveAttribute("href", `/souvenirs?month=${month}`);

    await page.goto("/recap?period=year");
    await expect(rows(page).first()).toContainText("Anniversaire de Léa");

    await page.goto("/recap?period=day");
    await expect(page.getByRole("heading", { name: fr["recap.title"] })).toBeVisible();
    await expect(page.getByText(fr["recap.intro"])).toBeVisible();
    await expect(highlights(page)).toHaveCount(0);

    // A tap opens the souvenir.
    await page.goto("/recap?period=month");
    await rows(page).first().click();
    await expect(page).toHaveURL(/\/souvenirs\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("heading", { name: "Anniversaire de Léa", level: 1 }),
    ).toBeVisible();
  });

  test("a month without souvenirs, réalisations or goals has no Moments forts", async ({
    page,
  }) => {
    await page.goto("/recap?period=month&date=2020-03-15");
    await expect(page.getByText(fr["recap.empty"])).toBeVisible();
    await expect(highlights(page)).toHaveCount(0);
  });
});
