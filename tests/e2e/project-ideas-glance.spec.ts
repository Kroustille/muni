import { expect, test, type Locator, type Page } from "@playwright/test";

import { PHONE, localDay, projectRow, seedCodeProjects, signInReady, t } from "./code-projects-helpers";
import { pushIdeas } from "./project-ideas-seed";

/**
 * 024 US3 (FR-018, FR-019): « {n} idées · Prochaine : {titre} » on the projects list rows, and
 * « Prochaine : {titre} » under each project of the Aujourd'hui « Projets » block. Reordering
 * (here pushed by another device) updates both.
 */

test.use(PHONE);

const LONG_TITLE =
  "Export CSV des lectures avec les notes, les citations, les dates de début et de fin, et les couvertures";

const todayRow = (page: Page, name: string): Locator =>
  page
    .getByTestId("today-project-row")
    .filter({ has: page.getByRole("link", { name: new RegExp(`^${name}`) }) });

/** The element really cuts its text on one line with « … » (FR-018: one line, ellipsis). */
async function cutOnOneLine(line: Locator): Promise<boolean> {
  return line.evaluate((element) => {
    const style = getComputedStyle(element);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
    return (
      style.textOverflow === "ellipsis" &&
      style.whiteSpace === "nowrap" &&
      element.scrollWidth > element.clientWidth &&
      element.getBoundingClientRect().height < lineHeight * 1.5
    );
  });
}

test("the projects list and Aujourd'hui show the next idea, and follow its order", async ({
  page,
}) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", days: [localDay(-1)] },
    { name: "Carnet", days: [localDay(-2)] },
    { name: "Budget", days: [localDay(-3)] },
  ]);
  const [, , third] = await pushIdeas(page, [
    { text: LONG_TITLE, projectId: ids.Muni!, projectRank: "a0" },
    { text: "Tri par date dans les souvenirs", projectId: ids.Muni!, projectRank: "a1" },
    { text: "Mode sombre des couvertures", projectId: ids.Muni!, projectRank: "a2" },
    // Realized and archived ideas are not « open »: they never count, nor show as next.
    {
      text: "Recherche plein texte",
      projectId: ids.Muni!,
      projectRank: "Zz",
      status: "realized",
      realizedOn: localDay(-1),
    },
    { text: "Thème de Noël", projectId: ids.Muni!, projectRank: "Zy", status: "archived" },
    { text: "Imprimer une recette", projectId: ids.Carnet!, projectRank: "a0" },
    // Budget has only a realized idea: no line, the row reads as in 020.
    {
      text: "Graphique des dépenses",
      projectId: ids.Budget!,
      projectRank: "a0",
      status: "realized",
      realizedOn: localDay(-3),
    },
    // A free idea belongs to no project.
    { text: "Apprendre la poterie" },
  ]);

  // Scenario 1: the list rows, with real plurals and the title cut on one line.
  await page.goto("/projects");
  await page.reload();
  const muniGlance = projectRow(page, "Muni").getByTestId("project-row-ideas");
  await expect(muniGlance).toHaveText(
    t("projectIdeas.glance.countNext_other")
      .replace("{count}", "3")
      .replace("{title}", LONG_TITLE),
  );
  expect(await cutOnOneLine(muniGlance)).toBe(true);
  await expect(projectRow(page, "Carnet").getByTestId("project-row-ideas")).toHaveText(
    t("projectIdeas.glance.countNext_one")
      .replace("{count}", "1")
      .replace("{title}", "Imprimer une recette"),
  );
  // Scenario 2: without open ideas, no line; the 020 meta stays.
  await expect(projectRow(page, "Budget").getByTestId("project-row-ideas")).toHaveCount(0);
  await expect(projectRow(page, "Budget")).toContainText(
    t("codeProjects.row.lastProgress").replace("{when}", "il y a 3 jours"),
  );

  // Scenario 3: Aujourd'hui « Projets », « Prochaine : {titre} », and the row opens the project.
  await page.goto("/");
  const muniToday = todayRow(page, "Muni").getByTestId("today-project-next");
  await expect(muniToday).toHaveText(
    t("projectIdeas.glance.next").replace("{title}", LONG_TITLE),
  );
  expect(await cutOnOneLine(muniToday)).toBe(true);
  await expect(todayRow(page, "Carnet").getByTestId("today-project-next")).toHaveText(
    t("projectIdeas.glance.next").replace("{title}", "Imprimer une recette"),
  );
  await expect(todayRow(page, "Budget").getByTestId("today-project-next")).toHaveCount(0);

  // Another device puts « Mode sombre des couvertures » at the top: both glances follow.
  await pushIdeas(page, [{ ...seedOf(third!), projectRank: "Zx" }]);
  await page.reload();
  await expect(todayRow(page, "Muni").getByTestId("today-project-next")).toHaveText(
    t("projectIdeas.glance.next").replace("{title}", "Mode sombre des couvertures"),
  );
  // A tap on the line opens the project (the row's link covers it).
  const box = (await todayRow(page, "Muni").getByTestId("today-project-next").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(new RegExp(`/projects/${ids.Muni}$`));

  await page.goto("/projects");
  await expect(projectRow(page, "Muni").getByTestId("project-row-ideas")).toHaveText(
    t("projectIdeas.glance.countNext_other")
      .replace("{count}", "3")
      .replace("{title}", "Mode sombre des couvertures"),
  );
});

/** The seed of an idea already pushed, to push a newer state of it. */
function seedOf(idea: {
  id: string;
  notes: string | null;
  title: string;
  projectId?: string | null;
  projectRank?: string | null;
  createdAt: string;
}) {
  return {
    id: idea.id,
    text: idea.notes ?? idea.title,
    projectId: idea.projectId ?? null,
    projectRank: idea.projectRank ?? null,
    createdAt: idea.createdAt,
  };
}
