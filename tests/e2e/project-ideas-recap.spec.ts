import { expect, test, type Locator, type Page } from "@playwright/test";

import { swipeRow } from "./list-row-helpers";
import {
  PHONE,
  localDay,
  projectRow,
  projectRows,
  seedCodeProjects,
  signInReady,
  t,
  undoToast,
} from "./code-projects-helpers";
import { readLocalIdeas } from "./ideas-helpers";
import { pushIdeas, waitForSeedOnDevice } from "./project-ideas-seed";
import { searchFor } from "./search-helpers";

/**
 * 024 US4: the summary's code part counts realized project ideas while the ideas part counts free ones
 * (FR-021); one celebration per realization (FR-022); search names the project (FR-023);
 * deleting a project takes its ideas, and « Annuler » brings them back (FR-020); an archived
 * project's ideas show nowhere but its page and search (US4-5): not on Aujourd'hui, never
 * resurfaced, not in the Idées list.
 */

test.use(PHONE);

const november = (day: number) => `2026-11-${String(day).padStart(2, "0")}`;
const noonIso = (day: string) => `${day}T11:00:00.000Z`;

const ideaRealized = (title: string) => t("celebration.ideaRealized").replace("{title}", title);
const earned = (title: string) => t("celebration.achievementEarned").replace("{title}", title);
const TEN_DAYS = t("progression.achievement.rule.code_progress_days_other").replace(
  "{count}",
  "10",
);
const FIRST_IDEA = t("progression.achievement.rule.ideas_realized_one");

/** Records every celebration the toast shows, in order (its sentence). */
async function recordCelebrations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __celebrations: string[] }).__celebrations = seen;
    let last = "";
    const observer = new MutationObserver(() => {
      const toast = document.querySelector('[data-testid="celebration-toast"]');
      const shown = toast?.getAttribute("data-state") === "shown";
      const text = shown
        ? (toast?.querySelector('[role="status"]')?.textContent?.trim() ?? "")
        : "";
      if (text !== last && text !== "") seen.push(text);
      last = text;
    });
    document.addEventListener("DOMContentLoaded", () =>
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      }),
    );
  });
}

const celebrations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __celebrations: string[] }).__celebrations);

/** The search result of an idea, by its title. */
const ideaResult = (page: Page, title: string) =>
  page.locator('li[data-type="idea"]').filter({ hasText: title });

test("the summary's code part adds the realized project ideas; its ideas part counts free ones only", async ({
  page,
}) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", createdDaysAgo: 120, days: [november(3), november(10)] },
    { name: "Vieux site", createdDaysAgo: 120, archived: true },
  ]);
  const seeded = await pushIdeas(page, [
    // Muni: two ideas on a recorded day, one on a day of its own.
    ...["Export CSV des lectures", "Tri par date dans les souvenirs"].map((text) => ({
      text,
      projectId: ids.Muni!,
      status: "realized" as const,
      realizedOn: november(10),
      createdAt: noonIso(november(2)),
    })),
    {
      text: "Mode sombre des couvertures",
      projectId: ids.Muni!,
      status: "realized",
      realizedOn: november(20),
      createdAt: noonIso(november(4)),
    },
    // An archived project's realized idea counts in the code line too.
    {
      text: "Refaire le pied de page",
      projectId: ids["Vieux site"]!,
      status: "realized",
      realizedOn: november(25),
      createdAt: noonIso(november(6)),
    },
    // Noted in November but open: it is a project's, so the ideas part ignores it.
    {
      text: "Recherche plein texte",
      projectId: ids.Muni!,
      projectRank: "a0",
      createdAt: noonIso(november(7)),
    },
    // October's realization: not November's.
    {
      text: "Icône de l'app",
      projectId: ids.Muni!,
      status: "realized",
      realizedOn: "2026-10-20",
      createdAt: noonIso("2026-10-02"),
    },
    // Free ideas: one realized on 21 November, one open.
    {
      text: "Planter un cerisier au fond du jardin",
      status: "realized",
      createdAt: noonIso(november(5)),
      stampAt: Date.parse(noonIso(november(21))),
    },
    { text: "Cours de poterie le samedi", createdAt: noonIso(november(8)) },
  ]);
  await page.goto("/");
  await page.reload();
  await waitForSeedOnDevice(page, {
    ideaIds: seeded.map((idea) => idea.id),
    projectIds: Object.values(ids),
  });

  const part = (kind: string) =>
    page.locator(`[data-testid="timeline-summary-part"][data-kind="${kind}"]`);
  /** A day's lines, but for the réalisations it earned (« Première idée réalisée »). */
  const lines = (day: number) =>
    page
      .locator(`[data-testid="timeline-day"][data-date="${november(day)}"]`)
      .locator('[data-testid="timeline-entry"]:not([data-kind="achievement"])');
  const kindOf = (line: Locator) => line.getByTestId("timeline-entry-kind");
  const progress = t("memories.timeline.codeLine");
  const realized = t("memories.timeline.kind.ideaRealized");

  await page.goto("/souvenirs?period=month&date=2026-11-15");
  await expect(part("code")).toHaveText("4 jours de code, 4 idées réalisées");
  await expect(part("ideas")).toHaveText("2 idées notées, 1 réalisée");
  // The free idea has its line, without a project's name.
  await expect(lines(21)).toHaveCount(1);
  await expect(kindOf(lines(21))).toHaveText(realized);
  await expect(lines(21)).toContainText("Planter un cerisier au fond du jardin");
  await expect(lines(21)).not.toContainText("Muni");
  // A day recorded shows « Avancée » beside its two ideas; a day held only by an idea, the idea.
  await expect(kindOf(lines(10)).filter({ hasText: progress })).toHaveCount(1);
  await expect(kindOf(lines(10)).filter({ hasText: realized })).toHaveCount(2);
  await expect(lines(20)).toHaveCount(1);
  await expect(kindOf(lines(20))).toHaveText(realized);
  await expect(lines(20)).toContainText("Mode sombre des couvertures");
  await expect(lines(20)).toContainText("Muni");
  await expect(lines(25)).toHaveCount(1);
  await expect(lines(25)).toContainText("Vieux site");

  // One idea, one day: the singulars.
  await page.goto("/souvenirs?period=month&date=2026-10-15");
  await expect(part("code")).toHaveText("1 jour de code, 1 idée réalisée");
  // A project idea alone makes no ideas part.
  await expect(part("ideas")).toHaveCount(0);
});

test("one celebration per realization: the milestone wins over « Idée réalisée »", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await recordCelebrations(page);
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    // Nine days of code: the next one is the tenth.
    { name: "Muni", days: Array.from({ length: 9 }, (_, i) => localDay(-(i + 1))) },
    { name: "Carnet" },
  ]);
  const [exportCsv, recipe] = await pushIdeas(page, [
    { text: "Export CSV des lectures", projectId: ids.Muni!, projectRank: "a0" },
    { text: "Imprimer une recette", projectId: ids.Carnet!, projectRank: "a0" },
  ]);
  await page.goto("/");
  await page.reload();
  await waitForSeedOnDevice(page, {
    ideaIds: [exportCsv!.id, recipe!.id],
    projectIds: Object.values(ids),
  });

  // Realizing today makes the tenth day of code: only « 10 jours de code » celebrates.
  await page.goto(`/items/${exportCsv!.id}`);
  await page.getByTestId("idea-realize").click();
  await expect(page.getByTestId("idea-state")).toContainText(t("status.realized"));
  await expect.poll(() => celebrations(page), { timeout: 30_000 }).toContain(earned(TEN_DAYS));
  // Past the undo toast (5 s) and a celebration's 4 s: nothing else comes.
  await page.waitForTimeout(6_000);
  expect(await celebrations(page)).toEqual([earned(TEN_DAYS)]);

  // No milestone: « Idée réalisée » once, even after realized → open → realized; a project idea
  // never earns « Première idée réalisée » (free ideas only).
  await page.goto(`/items/${recipe!.id}`);
  await page.getByTestId("idea-realize").click();
  await expect
    .poll(() => celebrations(page), { timeout: 30_000 })
    .toContain(ideaRealized("Imprimer une recette"));
  await page.getByTestId("idea-reopen").click();
  await page.getByTestId("idea-realize").click();
  await expect(page.getByTestId("idea-state")).toContainText(t("status.realized"));
  await page.waitForTimeout(9_000);
  const shown = await celebrations(page);
  expect(
    shown.filter((sentence) => sentence === ideaRealized("Imprimer une recette")),
  ).toHaveLength(1);
  expect(shown).not.toContain(earned(FIRST_IDEA));
});

test("search names the idea's project, and opens the idea", async ({ page }) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [{ name: "Muni", days: [localDay(-1)] }]);
  const [idea, free] = await pushIdeas(page, [
    { text: "Export CSV des lectures", projectId: ids.Muni!, projectRank: "a0" },
    { text: "Export des citations en PDF" },
  ]);
  await page.goto("/");
  await page.reload();
  await waitForSeedOnDevice(page, { ideaIds: [idea!.id, free!.id], projectIds: [ids.Muni!] });

  await page.goto("/search");
  await searchFor(page, "Export");
  await expect(ideaResult(page, "Export CSV des lectures")).toContainText(
    t("projectIdeas.search.meta").replace("{name}", "Muni"),
  );
  // A free idea reads as in 021.
  await expect(ideaResult(page, "Export des citations en PDF")).toContainText(t("type.idea"));
  await expect(ideaResult(page, "Export des citations en PDF")).not.toContainText("Muni");
  await ideaResult(page, "Export CSV des lectures").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/items/${idea!.id}$`));
});

test("deleting a project takes its ideas, and « Annuler » brings them back", async ({ page }) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", days: [localDay(-1)] },
    { name: "Carnet", days: [localDay(-2)] },
  ]);
  await pushIdeas(page, [
    { text: "Export CSV des lectures", projectId: ids.Muni!, projectRank: "a0" },
    {
      text: "Recherche plein texte",
      projectId: ids.Muni!,
      status: "realized",
      realizedOn: localDay(-3),
    },
    { text: "Imprimer une recette", projectId: ids.Carnet!, projectRank: "a0" },
    { text: "Apprendre la poterie" },
  ]);
  await page.goto("/projects");
  await page.reload();
  await expect(projectRow(page, "Muni").getByTestId("project-row-ideas")).toBeVisible();
  const liveTitles = async () => (await readLocalIdeas(page)).map((idea) => idea.title).sort();
  const everyTitle = [
    "Apprendre la poterie",
    "Export CSV des lectures",
    "Imprimer une recette",
    "Recherche plein texte",
  ];
  await expect.poll(liveTitles).toEqual(everyTitle);

  await swipeRow(projectRow(page, "Muni"), "left");
  await expect(undoToast(page)).toContainText(
    t("codeProjects.toast.deleted").replace("{name}", "Muni"),
  );
  await expect(projectRows(page)).toHaveCount(1);
  await expect.poll(liveTitles).toEqual(["Apprendre la poterie", "Imprimer une recette"]);

  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(projectRows(page)).toHaveCount(2);
  await expect.poll(liveTitles).toEqual(everyTitle);
  await expect(projectRow(page, "Muni").getByTestId("project-row-ideas")).toHaveText(
    t("projectIdeas.glance.countNext_one")
      .replace("{count}", "1")
      .replace("{title}", "Export CSV des lectures"),
  );

  // Once the undo is gone, they stay deleted, on this device and on the server.
  await swipeRow(projectRow(page, "Muni"), "left");
  await expect(undoToast(page)).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(liveTitles).toEqual(["Apprendre la poterie", "Imprimer une recette"]);
  await expect
    .poll(() => liveServerTitles(page), { timeout: 20_000 })
    .toEqual(["Apprendre la poterie", "Imprimer une recette"]);
});

/** Titles of the account's live ideas on the server (`/api/sync/pull`). */
async function liveServerTitles(page: Page): Promise<string[]> {
  const response = await page.request.get("/api/sync/pull?limit=500");
  expect(response.status()).toBe(200);
  const { items } = (await response.json()) as {
    items: { type: string; title: string; deleted_at: string | null }[];
  };
  return items
    .filter((item) => item.type === "idea" && item.deleted_at === null)
    .map((item) => item.title)
    .sort();
}

test("an archived project's ideas show only on its page and in search", async ({ page }) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", days: [localDay(-1)] },
    { name: "Vieux site", archived: true, days: [localDay(-2)] },
  ]);
  // Six weeks old: free ideas that age would be resurfacing candidates (021).
  const sixWeeksAgo = new Date(Date.now() - 42 * 86_400_000).toISOString();
  const seeded = await pushIdeas(page, [
    {
      text: "Export CSV des lectures",
      projectId: ids.Muni!,
      projectRank: "a0",
      createdAt: sixWeeksAgo,
    },
    {
      text: "Refaire le pied de page",
      projectId: ids["Vieux site"]!,
      projectRank: "a0",
      createdAt: sixWeeksAgo,
    },
  ]);
  await page.goto("/projects");
  await page.reload();
  await waitForSeedOnDevice(page, {
    ideaIds: seeded.map((idea) => idea.id),
    projectIds: Object.values(ids),
  });

  await expect(projectRow(page, "Muni").getByTestId("project-row-ideas")).toBeVisible();
  await page.getByTestId("projects-archived-toggle").click();
  await expect(projectRow(page, "Vieux site")).toBeVisible();
  await expect(projectRow(page, "Vieux site").getByTestId("project-row-ideas")).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByTestId("today-project-next")).toHaveText([
    t("projectIdeas.glance.next").replace("{title}", "Export CSV des lectures"),
  ]);
  await expect(page.getByText("Refaire le pied de page")).toHaveCount(0);
  // Neither idea resurfaces: a project's ideas, archived or not, are never candidates (FR-011).
  await expect(page.getByTestId("today-idea-resurfacing")).toHaveCount(0);

  // The Idées list leaves both out.
  await page.goto("/lists/ideas");
  await expect(page.getByRole("heading", { level: 1, name: t("list.ideas") })).toBeVisible();
  await expect(page.getByText("Refaire le pied de page")).toHaveCount(0);
  await expect(page.getByText("Export CSV des lectures")).toHaveCount(0);

  await page.goto("/search");
  await searchFor(page, "pied de page");
  await expect(ideaResult(page, "Refaire le pied de page")).toContainText(
    t("projectIdeas.search.meta").replace("{name}", "Vieux site"),
  );
});
