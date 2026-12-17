import { expect, test, type Locator, type Page } from "@playwright/test";

import { PHONE, createProject, localDay, signInReady, t, undoToast } from "./code-projects-helpers";
import {
  addIdeaOnPage,
  ideaMenuAction,
  openIdeaRow,
  openIdeaTitles,
} from "./project-ideas-page-helpers";

/** 024 US2: realize an idea, and the project moves on (spec US2 scenarios 1–6). */

test.use(PHONE);

const CSV = "Export CSV des lectures";
const TRI = "Tri par date dans les souvenirs";
const RECHERCHE = "Recherche plein texte";

const TODAY = localDay(0);
const YESTERDAY = localDay(-1);

/** The project page with three open ideas, in this order. */
async function projectWithIdeas(page: Page): Promise<string> {
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Muni" });
  await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
  for (const text of [CSV, TRI, RECHERCHE]) await addIdeaOnPage(page, text);
  return page.url();
}

const todayButton = (page: Page) => page.getByTestId("project-today");
const yesterdayButton = (page: Page) => page.getByTestId("project-yesterday");
const historyDays = (page: Page) => page.getByTestId("project-day");
const historyDay = (page: Page, day: string): Locator =>
  page.locator(`[data-testid="project-day"][data-day="${day}"]`);
const dayIdeas = (day: Locator) => day.getByTestId("project-day-idea");
const realizedToggle = (page: Page) => page.getByTestId("project-ideas-realized-toggle");

async function realize(page: Page, title: string): Promise<void> {
  await openIdeaRow(page, title).getByTestId("project-idea-realize").click();
  await expect(openIdeaRow(page, title)).toHaveCount(0);
}

/** A realized idea's menu (the « Réalisées » section open). */
async function realizedMenuAction(page: Page, title: string, action: string): Promise<void> {
  if ((await page.getByTestId("project-ideas-realized").count()) === 0) {
    await realizedToggle(page).click();
  }
  const row = page.getByTestId("project-idea-realized-row").filter({ hasText: title });
  await ideaMenuAction(page, title, action, row);
}

test("the check realizes today in one tap, the day counts once, and « Annuler » restores everything", async ({
  page,
}) => {
  await projectWithIdeas(page);
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("project-history-empty")).toBeVisible();

  // Scenario 1: one tap, the idea goes to « Réalisées » and today counts.
  await realize(page, TRI);
  await expect(realizedToggle(page)).toHaveText(/Réalisée · 1/);
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(historyDays(page)).toHaveCount(1);
  await expect(dayIdeas(historyDay(page, TODAY))).toHaveText([TRI]);
  await expect(page.getByTestId("project-summary")).toHaveText(/^1 jour d'avancée/);
  // « Annuler »: the idea is open again at its exact place, and today no longer counts.
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV, TRI, RECHERCHE]);
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(historyDays(page)).toHaveCount(0);
  await expect(realizedToggle(page)).toHaveCount(0);

  // Scenario 2: two ideas on one day, one day in the history listing both (each opens its idea).
  await realize(page, CSV);
  await realize(page, RECHERCHE);
  await expect(historyDays(page)).toHaveCount(1);
  await expect(dayIdeas(historyDay(page, TODAY))).toHaveText([CSV, RECHERCHE]);
  await expect(page.getByTestId("project-summary")).toHaveText(/^1 jour d'avancée/);
  await expect(realizedToggle(page)).toHaveText(/Réalisées · 2/);
  await realizedToggle(page).click();
  await expect(page.getByTestId("project-idea-realized-row")).toHaveCount(2);
  await dayIdeas(historyDay(page, TODAY)).filter({ hasText: RECHERCHE }).click();
  await expect(page).toHaveURL(/\/items\//);
  await expect(page.getByTestId("idea-text")).toContainText(RECHERCHE);
  await expect(page.getByTestId("idea-realized-on")).toBeVisible();
});

test("« Réalisée un autre jour », « Changer la date » and « Rouvrir » move the day by the rule", async ({
  page,
}) => {
  const projectUrl = await projectWithIdeas(page);

  // Scenario 3: « Réalisée un autre jour » › yesterday (the picker's first day).
  await ideaMenuAction(page, CSV, "realizedOtherDay");
  const picker = page.getByTestId("project-idea-day-picker");
  await expect(picker).toBeVisible();
  await expect(picker.getByTestId("project-day-input")).toHaveAttribute("max", TODAY);
  await expect(picker.getByTestId("project-day-input")).toHaveValue(YESTERDAY);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(picker).toHaveCount(0);
  await expect(yesterdayButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(dayIdeas(historyDay(page, YESTERDAY))).toHaveText([CSV]);

  // Scenario 4: its day moves to today; yesterday held only by it goes away.
  await realizedMenuAction(page, CSV, "changeDay");
  await picker.getByTestId("project-day-input").fill(TODAY);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(historyDay(page, YESTERDAY)).toHaveCount(0);
  await expect(dayIdeas(historyDay(page, TODAY))).toHaveText([CSV]);
  await expect(yesterdayButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "true");
  // Reopened: back at the end of the open ideas, and today counts no more.
  await realizedMenuAction(page, CSV, "reopen");
  await expect.poll(() => openIdeaTitles(page)).toEqual([TRI, RECHERCHE, CSV]);
  await expect(historyDays(page)).toHaveCount(0);
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "false");

  // The read view: « Réalisée le … » and « Changer la date ».
  await realize(page, TRI);
  await page.goto(projectUrl);
  await page.getByRole("link", { name: TRI, exact: true }).first().click();
  await expect(page.getByTestId("idea-realized-on")).toHaveText(/^Réalisée le /);
  await page.getByTestId("idea-change-day").click();
  await expect(picker).toBeVisible();
  await expect(picker.getByTestId("project-day-input")).toHaveValue(TODAY);
  await picker.getByTestId("project-day-input").fill(YESTERDAY);
  await picker.getByTestId("project-day-picker-confirm").click();
  await expect(picker).toHaveCount(0);
  await page.goto(projectUrl);
  await expect(dayIdeas(historyDay(page, YESTERDAY))).toHaveText([TRI]);
  await expect(historyDay(page, TODAY)).toHaveCount(0);
});

test("a day recorded by hand, or holding a note, stays when its idea is reopened (scenarios 5, 6)", async ({
  page,
}) => {
  await projectWithIdeas(page);

  // Scenario 5: « Avancé aujourd'hui » by hand, then an idea realized and reopened.
  await todayButton(page).click();
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "true");
  await realize(page, CSV);
  await expect(dayIdeas(historyDay(page, TODAY))).toHaveText([CSV]);
  await realizedMenuAction(page, CSV, "reopen");
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(historyDays(page)).toHaveCount(1);
  await expect(dayIdeas(historyDay(page, TODAY))).toHaveCount(0);

  // Scenario 6: yesterday held by an idea only, then a note on it, then the idea reopened.
  await ideaMenuAction(page, TRI, "realizedOtherDay");
  await page
    .getByTestId("project-idea-day-picker")
    .getByTestId("project-day-picker-confirm")
    .click();
  const yesterday = historyDay(page, YESTERDAY);
  await expect(dayIdeas(yesterday)).toHaveText([TRI]);
  // An idea-only day offers a note, and no « Retirer cette avancée ».
  await yesterday.getByTestId("project-day-row").click();
  const sheet = page.getByTestId("project-day-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("project-day-remove")).toHaveCount(0);
  await sheet.getByTestId("project-note-input").fill("tri branché sur l'index");
  await sheet.getByTestId("project-note-save").click();
  await expect(sheet).toHaveCount(0);
  await expect(yesterday).toContainText("tri branché sur l'index");
  await realizedMenuAction(page, TRI, "reopen");
  await expect(yesterday).toHaveCount(1);
  await expect(yesterday).toContainText("tri branché sur l'index");
  await expect(dayIdeas(yesterday)).toHaveCount(0);
  await expect(yesterdayButton(page)).toHaveAttribute("aria-pressed", "true");
});

test("on a day held only by ideas, « Avancé aujourd'hui » opens the note, and the read view's undo keeps the idea's place", async ({
  page,
}) => {
  const projectUrl = await projectWithIdeas(page);
  await realize(page, RECHERCHE);
  await expect(todayButton(page)).toHaveAttribute("aria-pressed", "true");
  // FR-014: a second tap opens the note sheet; saving the note records the day.
  await todayButton(page).click();
  const note = page.getByTestId("project-note-sheet");
  await expect(note).toBeVisible();
  await note.getByTestId("project-note-input").fill("recherche en local");
  await note.getByTestId("project-note-save").click();
  await expect(page.getByTestId("project-today-note")).toHaveText("recherche en local");

  // The read view realizes the first idea; « Annuler » puts it back first, not last (FR-017).
  await page.getByRole("link", { name: CSV, exact: true }).first().click();
  await page.getByTestId("idea-realize").click();
  await expect(page.getByTestId("idea-state")).toHaveAttribute("data-state", "realized");
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(page.getByTestId("idea-state")).toHaveAttribute("data-state", "open");
  await page.goto(projectUrl);
  await expect.poll(() => openIdeaTitles(page)).toEqual([CSV, TRI]);
});
