import { expect, test, type Page } from "@playwright/test";

import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import { PHONE, localDay, seedCodeProjects, signInReady, t } from "./code-projects-helpers";
import { closeQuickAdd, locators, quickAdd } from "./list-helpers";
import {
  ideaSection,
  openIdeaRow,
  openIdeaRows,
  openIdeaTitles,
} from "./project-ideas-page-helpers";
import { pushIdeas, waitForSeedOnDevice } from "./project-ideas-seed";

/**
 * 024 T2434: the project page's « Idées » for every reader. axe in both themes with the three
 * lists shown, every action reachable from a menu (no gesture needed, WCAG 2.5.1), the drag
 * handle's name and help, its `role="status"` lines, and a 320 px screen at 200 % text.
 */

test.use(PHONE);

const CSV = "Export CSV des lectures";
const TRI = "Tri par date dans les souvenirs";
const RECHERCHE = "Recherche plein texte";
const SOMBRE = "Mode sombre des couvertures";
const NOEL = "Thème de Noël";
const LONG =
  "Une idée au titre très long, qui doit passer à la ligne sans pousser la page vers la droite, même en grand texte";

/** fr.json with its `{name}` placeholders filled. */
const tf = (key: Parameters<typeof t>[0], values: Record<string, string | number>) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    t(key),
  );

const MENU_LABELS = {
  realizedOtherDay: t("projectIdeas.menu.realizedOtherDay"),
  changeDay: t("projectIdeas.detail.changeDay"),
  moveToTop: t("projectIdeas.menu.moveToTop"),
  moveUp: t("projectIdeas.menu.moveUp"),
  moveDown: t("projectIdeas.menu.moveDown"),
  reopen: t("projectIdeas.menu.reopen"),
  changeProject: t("projectIdeas.menu.changeProject"),
  detach: t("projectIdeas.menu.detach"),
  archive: t("projectIdeas.menu.archive"),
  delete: t("projectIdeas.menu.delete"),
};

const dragStatus = (page: Page) => ideaSection(page).getByRole("status");

/** No horizontal scroll: the screen reflows (WCAG 1.4.10). */
async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

/** Opens the menu named `menuName` from the keyboard; checks its buttons, then Escape. */
async function expectMenuByKeyboard(
  page: Page,
  menuName: string,
  actions: readonly (keyof typeof MENU_LABELS)[],
): Promise<void> {
  const button = page.getByRole("button", { name: menuName, exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByTestId("project-idea-menu-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-testid^="project-idea-action-"]')).toHaveText(
    actions.map((action) => MENU_LABELS[action]),
  );
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=project-idea-menu-sheet]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=project-idea-menu-sheet]" });
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
}

test("« Idées » on a project page: axe, menus for every action, drag by keyboard with its announcements, 320 px at 200 % (024 T2434)", async ({
  page,
}) => {
  test.slow();
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", days: [localDay(-1)] },
    { name: "Carnet", days: [localDay(-2)] },
  ]);
  const muni = ids.Muni!;
  const seeded = await pushIdeas(page, [
    { text: CSV, projectId: muni, projectRank: "a0" },
    { text: `${TRI}\nUne deuxième ligne`, projectId: muni, projectRank: "a1" },
    { text: RECHERCHE, projectId: muni, projectRank: "a2" },
    { text: LONG, projectId: muni, projectRank: "a3" },
    { text: SOMBRE, projectId: muni, status: "realized", realizedOn: localDay(-3) },
    { text: NOEL, projectId: muni, status: "archived" },
  ]);
  await page.goto(`/projects/${muni}`);
  await page.reload();
  await waitForSeedOnDevice(page, { ideaIds: seeded.map((idea) => idea.id), projectIds: [muni] });
  await expect(openIdeaRows(page)).toHaveCount(4);

  // The three lists shown: their toggles say so.
  for (const list of ["realized", "archived"] as const) {
    const toggle = page.getByTestId(`project-ideas-${list}-toggle`);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId(`project-ideas-${list}`)).toBeVisible();
  }
  await expect(
    ideaSection(page).getByRole("heading", { level: 2, name: t("projectIdeas.section.title") }),
  ).toBeVisible();
  await expect(
    ideaSection(page).getByRole("textbox", { name: t("projectIdeas.add.label") }),
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "[data-testid=project-ideas]" });
  await expectVisibleFocus(page, { include: "[data-testid=project-ideas]" });

  // Every control names its idea.
  for (const title of [CSV, TRI, RECHERCHE]) {
    const row = openIdeaRow(page, title);
    await expect(
      row.getByRole("button", { name: tf("projectIdeas.realizeA11y", { title }), exact: true }),
    ).toBeVisible();
    const handle = row.getByRole("button", {
      name: tf("projectIdeas.drag.handle", { title }),
      exact: true,
    });
    await expect(handle).toBeVisible();
    await expect(handle).toHaveAccessibleDescription(t("projectIdeas.drag.instructions"));
  }

  // Every action has a menu path, opened and closed from the keyboard.
  const menuOf = (title: string) => tf("projectIdeas.menu.label", { title });
  const OPEN_TAIL = ["changeProject", "detach", "archive", "delete"] as const;
  await expectMenuByKeyboard(page, menuOf(CSV), ["realizedOtherDay", "moveDown", ...OPEN_TAIL]);
  await expectMenuByKeyboard(page, menuOf(TRI), [
    "realizedOtherDay",
    "moveToTop",
    "moveUp",
    "moveDown",
    ...OPEN_TAIL,
  ]);
  await expectMenuByKeyboard(page, menuOf(LONG), [
    "realizedOtherDay",
    "moveToTop",
    "moveUp",
    ...OPEN_TAIL,
  ]);
  await expectMenuByKeyboard(page, menuOf(SOMBRE), [
    "changeDay",
    "reopen",
    "changeProject",
    "detach",
    "archive",
    "delete",
  ]);
  await expectMenuByKeyboard(page, menuOf(NOEL), ["reopen", "changeProject", "detach", "delete"]);

  // The sheets an action opens: « Réalisée un autre jour » and « Quel projet ? ».
  await page.getByRole("button", { name: menuOf(CSV), exact: true }).click();
  await page.getByTestId("project-idea-action-realizedOtherDay").click();
  const dayPicker = page.getByTestId("project-idea-day-picker");
  await expect(dayPicker).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=project-idea-day-picker]" });
  await page.keyboard.press("Escape");
  await expect(dayPicker).toHaveCount(0);
  await page.getByRole("button", { name: menuOf(CSV), exact: true }).click();
  await page.getByTestId("project-idea-action-changeProject").click();
  const picker = page.getByTestId("project-picker-sheet");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("button", { name: "Carnet", exact: true })).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=project-picker-sheet]" });
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  expect(await openIdeaTitles(page)).toEqual([CSV, TRI, RECHERCHE, LONG]);

  // Drag from the keyboard: Space, arrows, Space; each step read in the status line.
  const handleOf = (title: string) =>
    page.getByRole("button", { name: tf("projectIdeas.drag.handle", { title }), exact: true });
  await handleOf(CSV).focus();
  await page.keyboard.press("Space");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.picked", { title: CSV, position: 1, total: 4 }),
  );
  await page.keyboard.press("ArrowDown");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.moved", { position: 2, total: 4 }),
  );
  await page.keyboard.press("ArrowDown");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.moved", { position: 3, total: 4 }),
  );
  await page.keyboard.press("Space");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.dropped", { title: CSV, position: 3, total: 4 }),
  );
  await expect.poll(() => openIdeaTitles(page)).toEqual([TRI, RECHERCHE, CSV, LONG]);
  // The handle keeps the focus, and « Prochaine » follows the new first idea.
  await expect(handleOf(CSV)).toBeFocused();
  await expect(openIdeaRow(page, TRI).getByTestId("project-idea-next")).toBeVisible();

  // Escape puts it back where it was.
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.moved", { position: 2, total: 4 }),
  );
  await page.keyboard.press("Escape");
  await expect(dragStatus(page)).toHaveText(
    tf("projectIdeas.drag.cancelled", { title: CSV, position: 3 }),
  );
  await expect.poll(() => openIdeaTitles(page)).toEqual([TRI, RECHERCHE, CSV, LONG]);
  await expect(handleOf(CSV)).toBeFocused();

  // 200 % text at 320 px: the section reflows, every row keeps its controls on screen.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect(openIdeaRow(page, LONG)).toBeVisible();
  await expectNoHorizontalScroll(page);
  for (const title of [TRI, LONG]) {
    const row = openIdeaRow(page, title);
    for (const control of ["project-idea-realize", "project-idea-handle", "project-idea-menu"]) {
      const box = await row.getByTestId(control).boundingBox();
      expect(box, `${control} of « ${title} »`).not.toBeNull();
      expect(box!.x + box!.width, `${control} of « ${title} »`).toBeLessThanOrEqual(320.5);
    }
  }
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=project-ideas]" });
});

test("quick add's « Projet » and a project idea's read view pass axe and name their controls (024 T2434)", async ({
  page,
}) => {
  await signInReady(page);
  const ids = await seedCodeProjects(page, [
    { name: "Muni", days: [localDay(-1)] },
    { name: "Carnet", days: [localDay(-2)] },
  ]);
  const [idea] = await pushIdeas(page, [
    { text: CSV, projectId: ids.Muni!, status: "realized", realizedOn: localDay(-1) },
  ]);
  await page.goto(`/projects/${ids.Muni!}`);
  await page.reload();
  await waitForSeedOnDevice(page, { ideaIds: [idea!.id], projectIds: Object.values(ids) });

  // Quick add from the project page: the project is preset, and can be changed or cleared.
  await locators.quickAddButton(page).click();
  await quickAdd.chip(page, "idea").click();
  const sheet = quickAdd.sheet(page);
  await expect(sheet.getByTestId("quick-add-idea-project")).toHaveAccessibleName(/Muni/);
  await expect(sheet.getByTestId("quick-add-idea-project-clear")).toHaveAccessibleName(/.+/);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=quick-add-sheet]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=quick-add-sheet]" });
  await sheet.getByTestId("quick-add-idea-project-clear").click();
  await sheet.getByTestId("quick-add-idea-project-open").click();
  await expect(sheet.getByTestId("quick-add-idea-project-option")).toHaveText(["Carnet", "Muni"]);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=quick-add-sheet]" });
  await expectTargetsAtLeast44(page, { include: "[data-testid=quick-add-sheet]" });
  await closeQuickAdd(page);

  // The read view: « Projet : Muni », the realized day and its actions.
  await page.goto(`/items/${idea!.id}`);
  await expect(page.getByTestId("idea-project")).toHaveText(
    tf("projectIdeas.detail.project", { name: "Muni" }),
  );
  await expectNoSeriousA11yViolations(page);
  await expectTargetsAtLeast44(page, { include: "main" });
});
