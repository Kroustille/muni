import { expect, test, type Page } from "@playwright/test";
import {
  PHONE,
  localDay,
  seedCodeProjects,
  signInReady,
  t,
  undoToast,
} from "./code-projects-helpers";

test.use(PHONE);

const todayRows = (page: Page) => page.getByTestId("today-project-row");
const toggleFor = (page: Page, name: string) =>
  page.getByRole("button", {
    name: t("codeProjects.today.toggleA11y").replace("{name}", name),
    exact: true,
  });

test.describe("Projets de code in Aujourd'hui and Pratiques (020 US4)", () => {
  test("three recent projects in Aujourd'hui, one tap with « Annuler », and the Pratiques line", async ({
    page,
  }) => {
    await signInReady(page);
    await seedCodeProjects(page, [
      { name: "Carnet", days: [localDay(-1)] },
      { name: "Budget", days: [localDay(-3)] },
      { name: "Muni", days: [localDay(-12)] },
      { name: "Ancien site", archived: true, days: [localDay(-2)] },
      { name: "Vieux script", createdDaysAgo: 90, days: [localDay(-62)] },
    ]);
    await page.goto("/");
    await page.reload();

    const block = page.getByTestId("today-projects");
    await expect(block.getByRole("heading", { level: 2 })).toHaveText(
      t("codeProjects.today.title"),
    );
    await expect(todayRows(page)).toHaveCount(3);
    await expect(todayRows(page).getByRole("link")).toHaveText([/^Carnet/, /^Budget/, /^Muni/]);
    await expect(todayRows(page).first()).toContainText(
      t("codeProjects.row.lastProgress").replace("{when}", "hier"),
    );

    // One tap (SC-001), with « Annuler ».
    const toggle = toggleFor(page, "Carnet");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(undoToast(page)).toContainText(
      t("codeProjects.toast.recordedToday").replace("{name}", "Carnet"),
    );
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toContainText(t("codeProjects.today.toggleDone"));

    // Pratiques › Projets says so; after « Annuler », the line goes back to yesterday.
    await page.getByTestId("nav-slot-pratiques").filter({ visible: true }).click();
    const entry = page.getByTestId("practice-entry-projects");
    await expect(entry).toContainText(t("codeProjects.activity.today"));
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await page.getByTestId("nav-slot-today").filter({ visible: true }).click();
    await expect(toggleFor(page, "Carnet")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("nav-slot-pratiques").filter({ visible: true }).click();
    await expect(entry).toContainText(t("codeProjects.activity.last").replace("{when}", "hier"));

    // A tap on the done state opens today's note.
    await page.getByTestId("nav-slot-today").filter({ visible: true }).click();
    await toggleFor(page, "Budget").click();
    await expect(toggleFor(page, "Budget")).toHaveAttribute("aria-pressed", "true");
    await toggleFor(page, "Budget").click();
    const note = page.getByTestId("project-note-sheet");
    await expect(note).toBeVisible();
    await note.getByTestId("project-note-input").fill("Graphique des dépenses");
    await note.getByTestId("project-note-save").click();
    await expect(note).toHaveCount(0);
  });

  test("« Ta semaine » counts projects, not days of code (SC-008)", async ({ page }) => {
    await signInReady(page);
    // Monday of this week, in days back from today (011 weeks run Monday to Sunday).
    const sinceMonday = (new Date().getDay() + 6) % 7;
    await seedCodeProjects(page, [
      // Two entries on one project when the week already holds two days.
      { name: "Carnet", days: sinceMonday > 0 ? [localDay(0), localDay(-1)] : [localDay(0)] },
      { name: "Budget", days: [localDay(0)] },
    ]);
    await page.goto("/");
    await page.reload();
    await expect(page.getByTestId("today-week")).toContainText(
      t("today.week.codeProject_other").replace("{count}", "2").replaceAll("**", ""),
    );
  });

  test("no block without a recent project", async ({ page }) => {
    await signInReady(page);
    await seedCodeProjects(page, [
      { name: "Ancien site", archived: true, days: [localDay(-2)] },
      { name: "Vieux script", createdDaysAgo: 90, days: [localDay(-45)] },
    ]);
    await page.goto("/pratiques");
    await page.reload();
    // The pull has landed once the line knows the archived project's progress.
    await expect(page.getByTestId("practice-entry-projects")).toContainText(
      t("codeProjects.activity.last").replace("{when}", "il y a 2 jours"),
    );
    await page.getByTestId("nav-slot-today").filter({ visible: true }).click();
    await page.waitForFunction(() => performance.getEntriesByName("muni:today-ready").length > 0);
    await expect(page.getByTestId("today-projects")).toHaveCount(0);
    await expect(page.getByTestId("today-welcome")).toHaveCount(0);
  });
});
