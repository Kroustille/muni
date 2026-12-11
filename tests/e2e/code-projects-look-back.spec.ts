import { expect, test, type Page } from "@playwright/test";
import {
  PHONE,
  localDay,
  localProgressCount,
  projectRow,
  projectRows,
  seedCodeProjects,
  undoToast,
  signInReady,
  t,
} from "./code-projects-helpers";
import { swipeRow } from "./list-row-helpers";

test.use(PHONE);

const codeSection = (page: Page) => page.getByRole("region", { name: t("recap.section.code") });
const celebration = (page: Page) =>
  page
    .getByTestId("celebration-toast")
    .filter({ hasText: t("celebration.achievementEarned").split(" {")[0]! });

/**
 * Twelve days of one month for the récap: this month when it already holds twelve days (« ce
 * mois-ci »), else the twelve first days of last month (a past period has no phrase).
 */
function twelveDays(): { days: string[]; recapUrl: string; summary: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const current = now.getDate() >= 12;
  const month = current ? now : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prefix = `${month.getFullYear()}-${pad(month.getMonth() + 1)}`;
  const days = Array.from({ length: 12 }, (_, n) => `${prefix}-${pad(n + 1)}`);
  const daysText = t("recap.code.days_other").replace("{count}", "12");
  return {
    days,
    recapUrl: `/recap?period=month&date=${prefix}-01`,
    summary: current ? `${daysText} ${t("recap.code.period.month")}` : daysText,
  };
}

test.describe("Projets de code in Récap, fil de vie and réalisations (020 US5)", () => {
  test("the récap month counts distinct days, lists every progress, and forgets a deleted project", async ({
    page,
  }) => {
    await signInReady(page);
    const { days, recapUrl, summary } = twelveDays();
    // 15 entries on 2 projects over 12 days (SC-008).
    await seedCodeProjects(page, [
      { name: "Carnet", days, notes: { [days[3]!]: "Import des recettes" } },
      { name: "Budget", days: [days[0]!, days[5]!, days[11]!] },
    ]);
    // The récap reads the device once: wait until every day is pulled (the rows show with the
    // projects, before their progress is stored).
    await page.goto("/projects");
    await page.reload();
    await expect(projectRows(page)).toHaveCount(2);
    await expect.poll(() => localProgressCount(page)).toBe(15);
    await page.goto(recapUrl);

    const section = codeSection(page);
    await expect(section.getByRole("heading", { level: 2 })).toHaveText(
      `${t("recap.section.code")} (15)`,
    );
    await expect(section.getByTestId("recap-code-summary")).toHaveText(summary);
    await expect(section.getByRole("listitem")).toHaveCount(15);
    await expect(section.getByRole("link", { name: /Import des recettes/ })).toHaveAttribute(
      "href",
      /\/projects\/[0-9a-f-]{36}$/,
    );

    await page.goto("/projects");
    await swipeRow(projectRow(page, "Budget"), "left");
    await expect(projectRow(page, "Budget")).toHaveCount(0);
    await page.goto(recapUrl);
    await expect(section.getByRole("listitem")).toHaveCount(12);
  });

  test("the 10th day of code earns one réalisation; an ordinary tap none; the « Code » chip", async ({
    page,
  }) => {
    await signInReady(page);
    // Nine days of code (none today, none yesterday) on a project noted long ago.
    await seedCodeProjects(page, [
      {
        name: "Muni",
        createdDaysAgo: 60,
        days: Array.from({ length: 9 }, (_, n) => localDay(-2 - n)),
      },
    ]);
    await page.goto("/projects");
    await page.reload();
    await projectRow(page, "Muni").getByRole("link").click();
    await expect(page.getByTestId("project-summary")).toContainText("9");

    // The celebration waits for the 5 s « Annuler » toast (one toast at a time).
    await page.getByTestId("project-today").click();
    await expect(celebration(page)).toContainText(
      t("celebration.achievementEarned").replace(
        "{title}",
        t("progression.achievement.rule.code_progress_days_other").replace("{count}", "10"),
      ),
      { timeout: 12_000 },
    );
    await expect(celebration(page)).toHaveCount(1);
    await expect(celebration(page)).toHaveCount(0, { timeout: 15_000 });

    // The 11th day is an ordinary tap.
    await page.getByTestId("project-yesterday").click();
    await expect(page.getByTestId("project-yesterday")).toHaveAttribute("aria-pressed", "true");
    await expect(undoToast(page)).toHaveCount(0, { timeout: 8_000 });
    for (let waited = 0; waited < 3_000; waited += 250) {
      await expect(celebration(page)).toHaveCount(0);
      await page.waitForTimeout(250);
    }

    // Fil de vie: « Code » keeps only the days of code.
    await page.goto("/souvenirs");
    const entries = page.getByTestId("timeline-entry");
    await expect(entries.first()).toBeVisible();
    await page.getByTestId("timeline-filter-code").click();
    await expect(page.getByTestId("timeline-filter-code")).toHaveAttribute("aria-pressed", "true");
    await expect(entries.first()).toContainText("Muni");
    await expect(entries.first().getByTestId("timeline-entry-kind")).toHaveText(
      t("memories.timeline.codeLine"),
    );
    const texts = await entries.allTextContents();
    expect(texts.every((text) => text.includes("Muni"))).toBe(true);
  });
});
