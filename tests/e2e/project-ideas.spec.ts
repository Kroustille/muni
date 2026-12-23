import { expect, test, type Page } from "@playwright/test";

import { PHONE, createProject, openSecondDevice, signInReady, t } from "./code-projects-helpers";
import { openField } from "./direct-edit-helpers";
import { closeQuickAdd, locators, quickAdd } from "./list-helpers";
import {
  SYNC_WITHIN_MS,
  addIdeaOnPage,
  ideaMenuAction,
  ideaSection,
  openIdeaRow,
  openIdeaRows,
  openIdeaTitles,
  pickProject,
  pullIdeas,
} from "./project-ideas-page-helpers";

/** 024 US1: note the next things to build in a project (spec US1 scenarios 1–6). */

test.use(PHONE);

const CSV = "Export CSV des lectures";
const TRI = "Tri par date dans les souvenirs";
const RECHERCHE = "Recherche plein texte";

async function newProject(page: Page, name: string): Promise<string> {
  await page.goto("/projects");
  await createProject(page, { name });
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.url();
}

/** The idea's read view, from a link on the current page. */
async function openIdea(page: Page, title: string): Promise<void> {
  const href = await page
    .getByRole("link", { name: title, exact: true })
    .first()
    .getAttribute("href");
  expect(href).toMatch(/^\/items\//);
  await page.goto(href!);
  await expect(page.getByTestId("idea-text")).toContainText(title);
}

/** « Noter l'idée » in quick add (the field, then the save row). */
async function noteIdea(page: Page, text: string): Promise<void> {
  await quickAdd.input(page).fill(text);
  await quickAdd.ideaSave(page).click();
  await expect(quickAdd.input(page)).toHaveValue("");
}

test("ideas on the page: add without a tap, « Prochaine », reorder from the menu, kept offline and after a reload", async ({
  page,
}) => {
  await signInReady(page);
  const projectUrl = await newProject(page, "Muni");
  await expect(
    ideaSection(page).getByRole("heading", { name: t("projectIdeas.section.title") }),
  ).toBeVisible();
  await expect(ideaSection(page).getByTestId("project-ideas-empty")).toHaveText(
    t("projectIdeas.empty"),
  );
  // Load the page itself once online, so the offline reload finds it in the cache.
  await page.reload();
  await expect(ideaSection(page)).toBeVisible();

  await page.context().setOffline(true);
  // Scenario 1: the field clears and keeps focus, so the next one is typed right away.
  await addIdeaOnPage(page, CSV);
  await expect(page.getByTestId("project-idea-input")).toBeFocused();
  await page.keyboard.type(TRI);
  await page.keyboard.press("Enter");
  await expect(openIdeaRow(page, TRI)).toBeVisible();
  await page.keyboard.type(RECHERCHE);
  await page.keyboard.press("Enter");
  await expect(openIdeaRows(page)).toHaveCount(3);
  expect(await openIdeaTitles(page)).toEqual([CSV, TRI, RECHERCHE]);
  await expect(openIdeaRow(page, CSV).getByTestId("project-idea-next")).toHaveText(
    t("projectIdeas.next"),
  );
  await expect(page.getByTestId("project-idea-next")).toHaveCount(1);
  // A drag handle per row (the drag itself has a component test).
  await expect(
    openIdeaRow(page, CSV).getByRole("button", { name: `Déplacer « ${CSV} »` }),
  ).toBeVisible();

  // Scenario 2: « Mettre en haut », « Descendre », « Monter ».
  await ideaMenuAction(page, RECHERCHE, "moveToTop");
  await expect.poll(() => openIdeaTitles(page)).toEqual([RECHERCHE, CSV, TRI]);
  await expect(openIdeaRow(page, RECHERCHE).getByTestId("project-idea-next")).toBeVisible();
  await ideaMenuAction(page, CSV, "moveDown");
  await expect.poll(() => openIdeaTitles(page)).toEqual([RECHERCHE, TRI, CSV]);
  await ideaMenuAction(page, CSV, "moveUp");
  await expect.poll(() => openIdeaTitles(page)).toEqual([RECHERCHE, CSV, TRI]);

  // Offline reload: the device store keeps the order.
  await page.reload();
  await expect(openIdeaRows(page)).toHaveCount(3);
  expect(await openIdeaTitles(page)).toEqual([RECHERCHE, CSV, TRI]);

  // Online: the order reaches the server, and holds after another reload.
  await page.context().setOffline(false);
  await expect(async () => {
    const ideas = await pullIdeas(page);
    expect(ideas).toHaveLength(3);
    expect(ideas.every((idea) => idea.project_id === projectUrl.split("/").pop())).toBe(true);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await page.reload();
  await expect(openIdeaRows(page)).toHaveCount(3);
  expect(await openIdeaTitles(page)).toEqual([RECHERCHE, CSV, TRI]);

  // Scenario 5: the Idées list and its Bibliothèque count leave project ideas out.
  await page.goto("/library");
  await expect(page.getByTestId("library-entry-ideas")).toContainText(t("library.empty"));
  await page.goto("/lists/ideas");
  await expect(page.getByRole("heading", { level: 1, name: t("list.ideas") })).toBeVisible();
  await expect(page.getByRole("link", { name: CSV })).toHaveCount(0);
});

test("quick add: a chosen project, the preset on its page, and cleared → a free idea", async ({
  page,
}) => {
  await signInReady(page);
  await newProject(page, "Carnet");
  const muniUrl = await newProject(page, "Muni");
  await addIdeaOnPage(page, CSV);

  // From the projects list: « Idée », then « Projet » › Muni.
  await page.goto("/projects");
  await locators.quickAddButton(page).click();
  await quickAdd.chip(page, "idea").click();
  const projectField = quickAdd.sheet(page).getByTestId("quick-add-idea-project");
  await expect(projectField).toHaveCount(0);
  await quickAdd.sheet(page).getByTestId("quick-add-idea-project-open").click();
  const options = quickAdd.sheet(page).getByTestId("quick-add-idea-project-option");
  await expect(options).toHaveText(["Carnet", "Muni"]);
  await options.filter({ hasText: "Muni" }).click();
  await expect(projectField).toContainText("Muni");
  await noteIdea(page, TRI);
  // The project stays chosen for the next one.
  await expect(projectField).toContainText("Muni");
  await closeQuickAdd(page);

  await page.goto(muniUrl);
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV, TRI]);

  // Scenario 3: opened from the project page, the project is preset; it can be cleared.
  await locators.quickAddButton(page).click();
  await quickAdd.chip(page, "idea").click();
  await expect(projectField).toContainText("Muni");
  await expect(projectField).toHaveAccessibleName(/Muni/);
  await noteIdea(page, RECHERCHE);
  await quickAdd.sheet(page).getByTestId("quick-add-idea-project-clear").click();
  await expect(projectField).toHaveCount(0);
  await noteIdea(page, "Changer la police");
  await closeQuickAdd(page);
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV, TRI, RECHERCHE]);

  // The cleared one is a free idea: in the Idées list, counted in Bibliothèque.
  await page.goto("/lists/ideas");
  await expect(page.getByTestId("list-count")).toHaveText("1 idée");
  await expect(page.getByRole("link", { name: "Changer la police" })).toBeVisible();
  await expect(page.getByRole("link", { name: CSV })).toHaveCount(0);
  await page.goto("/library");
  await expect(page.getByTestId("library-entry-ideas")).toContainText("1 idée");
});

test("the read view: attach a free idea, change its project, detach it", async ({ page }) => {
  await signInReady(page);
  const carnetUrl = await newProject(page, "Carnet");
  const muniUrl = await newProject(page, "Muni");
  await addIdeaOnPage(page, CSV);

  // A free idea from the Idées list's +.
  await page.goto("/lists/ideas");
  await locators.quickAddButton(page).click();
  await expect(quickAdd.chip(page, "idea")).toHaveAttribute("aria-pressed", "true");
  await noteIdea(page, TRI);
  await closeQuickAdd(page);
  await openIdea(page, TRI);
  await expect(page.getByTestId("idea-project")).toHaveCount(0);
  // A free idea goes back to « Idées ».
  const back = page.getByTestId("detail-back");
  await expect(back).toHaveText(t("list.ideas"));
  await expect(back).toHaveAttribute("href", "/lists/ideas");

  // Scenario 4: « Rattacher à un projet » › Muni: at the end of its open ideas.
  await page.getByTestId("idea-attach").click();
  await pickProject(page, "Muni");
  const projectLink = page.getByTestId("idea-project");
  await expect(projectLink).toHaveText(t("projectIdeas.detail.project").replace("{name}", "Muni"));
  await expect(projectLink).toHaveAttribute("href", new URL(muniUrl).pathname);
  // A project idea goes back to its project, named.
  await expect(back).toHaveText("Muni");
  await expect(back).toHaveAttribute("href", new URL(muniUrl).pathname);
  await page.goto("/lists/ideas");
  await expect(page.getByRole("heading", { level: 1, name: t("list.ideas") })).toBeVisible();
  await expect(page.getByRole("link", { name: TRI })).toHaveCount(0);
  await page.goto(muniUrl);
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV, TRI]);

  // « Changer de projet » › Carnet.
  await openIdea(page, TRI);
  await openField(page, "project");
  await pickProject(page, "Carnet");
  await expect(projectLink).toHaveText(
    t("projectIdeas.detail.project").replace("{name}", "Carnet"),
  );
  await expect(back).toHaveText("Carnet");
  await back.click();
  await expect(page).toHaveURL(carnetUrl);
  await expect.poll(() => openIdeaTitles(page)).toEqual([TRI]);
  await page.goto(muniUrl);
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV]);

  // « Détacher du projet »: back in the Idées list.
  await page.goto(carnetUrl);
  await openIdea(page, TRI);
  await page.getByTestId("idea-detach").click();
  await expect(projectLink).toHaveCount(0);
  await expect(page.getByTestId("idea-attach")).toBeVisible();
  // Free again: back to « Idées ».
  await expect(back).toHaveText(t("list.ideas"));
  await back.click();
  await expect(page).toHaveURL(/\/lists\/ideas$/);
  await expect(page.getByRole("link", { name: TRI })).toBeVisible();
  await expect(page.getByTestId("list-count")).toHaveText("1 idée");

  // The same project actions from the page's row menu.
  await page.goto(muniUrl);
  await ideaMenuAction(page, CSV, "changeProject");
  await pickProject(page, "Carnet");
  await expect(openIdeaRows(page)).toHaveCount(0);
  await page.goto(carnetUrl);
  await ideaMenuAction(page, CSV, "detach");
  await expect(openIdeaRows(page)).toHaveCount(0);
  await page.goto("/lists/ideas");
  await expect(page.getByTestId("list-count")).toHaveText("2 idées");

  // « Supprimer » on a project idea's read view goes back to its project.
  await page.goto(muniUrl);
  await addIdeaOnPage(page, RECHERCHE);
  await openIdea(page, RECHERCHE);
  await expect(back).toHaveText("Muni");
  await page.getByTestId("detail-delete").click();
  await expect(page).toHaveURL(muniUrl);
  await expect(openIdeaRows(page)).toHaveCount(0);
});

test("two devices reorder the same project's ideas offline: one order everywhere (scenario 6)", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  const muniUrl = await newProject(page, "Muni");
  for (const text of [CSV, TRI, RECHERCHE]) await addIdeaOnPage(page, text);
  await expect(async () => {
    expect(await pullIdeas(page)).toHaveLength(3);
  }).toPass({ timeout: SYNC_WITHIN_MS });

  const other = await openSecondDevice(browser, page);
  await other.goto("/projects");
  await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await other.goto(muniUrl);
  await expect(async () => {
    await other.reload();
    await expect(openIdeaRows(other)).toHaveCount(3, { timeout: 1_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  expect(await openIdeaTitles(other)).toEqual([CSV, TRI, RECHERCHE]);

  await page.context().setOffline(true);
  await other.context().setOffline(true);
  await ideaMenuAction(page, RECHERCHE, "moveToTop");
  await expect.poll(() => openIdeaTitles(page)).toEqual([RECHERCHE, CSV, TRI]);
  await ideaMenuAction(other, CSV, "moveDown");
  await expect.poll(() => openIdeaTitles(other)).toEqual([TRI, CSV, RECHERCHE]);
  await page.context().setOffline(false);
  await other.context().setOffline(false);

  // Each device moved one idea: both moves hold, nothing lost or doubled.
  const expected = [RECHERCHE, TRI, CSV];
  await expect(async () => {
    await page.reload();
    await other.reload();
    await expect(openIdeaRows(page)).toHaveCount(3, { timeout: 1_000 });
    await expect(openIdeaRows(other)).toHaveCount(3, { timeout: 1_000 });
    expect(await openIdeaTitles(page)).toEqual(expected);
    expect(await openIdeaTitles(other)).toEqual(expected);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await other.context().close();
});
