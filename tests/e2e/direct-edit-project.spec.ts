import { expect, test, type Page } from "@playwright/test";

import { codeProgressToWire, type CodeProgress } from "../../src/domain/code-progress";
import { codeProjectToWire, type CodeProject } from "../../src/domain/code-project";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import {
  dayRow,
  localDay,
  PHONE,
  signInReady,
  t,
  undoToast,
  writeDayNote,
} from "./code-projects-helpers";
import {
  add,
  button,
  changeButton,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  leaveField,
  openField,
  outboxIds,
  seedFullProject,
  seedProject,
  seedProjectDay,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 028 stage 5 (T2887): a project's name, its link and the note of its days are changed where they are
 * read. Every field changed then undone is walked by `direct-edit-table`; recording and removing days
 * by `code-projects-history`.
 */

const YESTERDAY = localDay(-1);
const EARLIER = localDay(-3);

/** What this page edits in place; the ideas under it cut their long titles on purpose (024). */
const EDITED = [
  "main > header",
  "[data-testid=project-progress]",
  "[data-testid=edit-settings]",
  "[data-testid=project-day-row]",
].join(", ");

const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const title = (page: Page) => page.getByTestId("project-title");
const entry = (page: Page, day: string) =>
  page.locator(`[data-testid=project-day][data-day="${day}"]`);

const storedProject = async (page: Page, id: string) =>
  (await storedRow<CodeProject>(page, "codeProjects", id))!;
const storedDay = async (page: Page, id: string) =>
  (await storedRow<CodeProgress>(page, "codeProgress", id))!;

async function openPage(page: Page, project: CodeProject): Promise<void> {
  await page.goto(`/projects/${project.id}`);
  await expect(title(page)).toHaveText(project.name);
}

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await page.getByTestId("undo-toast-action").click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device deletes them; this one receives it with its next sync. */
async function deleteElsewhere(
  page: Page,
  { project, day }: { project: CodeProject; day?: CodeProgress },
): Promise<void> {
  const deletedAt = new Date().toISOString();
  const deleted = {
    fields_updated_at: { deleted_at: `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028` },
  };
  const response = await page.request.post("/api/sync/code-projects/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      projects: [
        day === undefined
          ? { ...codeProjectToWire({ ...project, deletedAt }), ...deleted }
          : codeProjectToWire(project),
      ],
      progress:
        day === undefined ? [] : [{ ...codeProgressToWire({ ...day, deletedAt }), ...deleted }],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline, from a bare page: « + Lien », the name, a day's note, each by itself", async ({
    page,
  }) => {
    await signInReady(page);
    const project = await seedProject(page, "Carnet");
    const day = await seedProjectDay(page, project, EARLIER);
    await openPage(page, project);
    await page.context().setOffline(true);

    // The link: what is expected is said, then it opens or changes, and goes once emptied.
    await page.locator(add("url")).tap();
    await input(page).fill("forge.example/carnet");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("codeProjects.field.urlInvalid"));
    await input(page).fill("https://forge.example/carnet");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.added.link"));
    await expect(page.getByTestId("project-link")).toHaveAttribute(
      "href",
      "https://forge.example/carnet",
    );
    await expect(page.locator(add("url"))).toHaveCount(0);
    expect(Object.keys((await storedProject(page, project.id)).fieldsUpdatedAt)).toEqual(["url"]);
    await typeInField(page, "url", " ");
    await leaveField(page, "enter");
    await undoing(page, t("edit.removed.link"));
    await expect(page.getByTestId("project-link-address")).toHaveText("forge.example/carnet");

    // The name is never empty, and never cut.
    await typeInField(page, "name", " ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.nameBack"));
    await typeInField(page, "name", "a".repeat(101));
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("codeProjects.field.nameTooLong"));
    await input(page).fill("Carnet de recettes");
    await leaveField(page, "enter");
    await undoing(page, t("edit.saved.name"));
    await expect(title(page)).toHaveText("Carnet");

    // A day without a note offers one; emptied, it offers one again and stays a day.
    const row = dayRow(page, EARLIER);
    await row.getByTestId("project-day-add-note").tap();
    await input(page).fill("b".repeat(281));
    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-message")).toHaveText(t("codeProjects.note.tooLong"));
    await writeDayNote(page, EARLIER, "Refonte du login.\nEt deux tests.");
    await expect(toast(page)).toContainText(t("edit.added.dayNote"));
    expect((await storedDay(page, day.id)).note).toBe("Refonte du login.\nEt deux tests.");
    await row.getByTestId("edit-read").tap();
    await writeDayNote(page, EARLIER, "");
    await expect(toast(page)).toContainText(t("edit.removed.dayNote"));
    await expect(row.getByTestId("project-day-add-note")).toBeVisible();
    expect(await storedDay(page, day.id)).toMatchObject({ note: null, deletedAt: null });
    expect(await outboxIds(page, "codeProjectOutbox")).toEqual([project.id]);
    expect(await outboxIds(page, "codeProgressOutbox")).toEqual([day.id]);
    await page.context().setOffline(false);
  });

  test("« Retirer ce jour » keeps the words just typed: « Annuler » brings the day back with them", async ({
    page,
  }) => {
    await signInReady(page);
    const { project, day } = await seedFullProject(page);
    await openPage(page, project);
    await expect(page.getByTestId("project-day-remove")).toHaveCount(0);
    await typeInField(page, "note", "Tout refait.");
    await page.getByTestId("project-day-remove").tap();
    await expect(entry(page, YESTERDAY)).toHaveCount(0);
    await expect(page.getByTestId("project-history-empty")).toBeVisible();
    await undoing(page, t("codeProjects.toast.removed"));
    await expect(dayRow(page, YESTERDAY)).toContainText("Tout refait.");
    expect(await storedDay(page, day.id)).toMatchObject({ note: "Tout refait.", deletedAt: null });

    // « ⋯ » no longer edits, and « Supprimer » can be undone from the list.
    await page.getByTestId("project-menu").tap();
    await expect(page.getByTestId("project-menu-sheet").getByRole("listitem")).toHaveText([
      t("codeProjects.action.archive"),
      t("codeProjects.action.delete"),
    ]);
    await page.getByTestId("project-menu-delete").tap();
    await expect(page).toHaveURL(/\/projects$/u);
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .tap();
    await expect(page.getByTestId("project-row")).toHaveCount(1);
  });

  test("removed on another device while its note is typed: the words are kept, offered, and restored", async ({
    page,
  }) => {
    await signInReady(page);
    const { project, day } = await seedFullProject(page);
    const isRemoved = async () => (await storedDay(page, day.id)).deletedAt !== null;
    await openPage(page, project);
    await typeInField(page, "note", "Écrit pendant ce temps.");
    await deleteElsewhere(page, { project, day });
    await expect.poll(isRemoved).toBe(true);
    await expect(input(page)).toHaveValue("Écrit pendant ce temps.");

    // Left by going away: the day comes back on the page with its words only, to take or to forget.
    await page.goto("/projects");
    await openPage(page, project);
    await expect(entry(page, YESTERDAY)).toContainText(t("codeProjects.day.gone"));
    await expect(page.getByTestId("project-history-empty")).toBeVisible();
    await page.getByTestId("edit-found-resume").tap();
    await expect(input(page)).toHaveValue("Écrit pendant ce temps.");
    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-gone")).toHaveText(t("codeProjects.day.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(input(page)).toHaveCount(0);
    await expect(dayRow(page, YESTERDAY)).toContainText("Écrit pendant ce temps.");
    expect(await storedDay(page, day.id)).toMatchObject({
      note: "Écrit pendant ce temps.",
      deletedAt: null,
    });
  });

  test("a project deleted on another device: « Restaurer » brings it back", async ({ page }) => {
    await signInReady(page);
    const project = await seedProject(page, "Carnet");
    await openPage(page, project);
    await deleteElsewhere(page, { project });
    await expect(page.getByTestId("project-gone")).toHaveText(t("codeProjects.page.deleted"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(title(page)).toHaveText("Carnet");
    expect((await storedProject(page, project.id)).deletedAt).toBeNull();
  });

  test("axe in light and dark, 44 px targets, and whole at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const { project } = await seedFullProject(page);
    await seedProjectDay(page, project, EARLIER);
    await seedLocal(page, {
      items: [
        buildItem({
          type: "idea",
          title: "Tri par date",
          notes: "Tri par date",
          status: "realized",
          realizedOn: EARLIER,
          projectId: project.id,
        }),
      ],
    });
    const check = (where: string) =>
      test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        await expectApart(page, where);
      });
    await openPage(page, project);
    await expect(page.getByTestId("project-day-idea")).toBeVisible();
    await check("read, with the hint");
    await openField(page, "note");
    await check("the note, open");

    const long = {
      ...project,
      name: "Anticonstitutionnellement-développement-durable",
      url: `https://forge.example/${"chemin-tres-long-".repeat(5)}fin`,
    };
    await seedLocal(page, { codeProjects: [long] });
    await openPage(page, long);
    await setScreen(page, 320, 200);
    await expectWhole(page, "read", EDITED);
    await expectApart(page, "read");
    for (const field of ["name", "url", "note"]) {
      await openField(page, field);
      await expectWhole(page, `${field}, open`, EDITED);
      await expectApart(page, `${field}, open`);
      await leaveField(page, "escape");
      await expect(input(page)).toHaveCount(0);
    }
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: each field found, changed and left; the focus is never lost", async ({
    page,
  }) => {
    await signInReady(page);
    const { project, day } = await seedFullProject(page);
    await openPage(page, project);

    await tabTo(page, button("name"));
    await expect(page.locator(button("name"))).toHaveText("Modifier le nom");
    await page.keyboard.press("Enter");
    await page.keyboard.type(" salées");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("name"));
    expect((await storedProject(page, project.id)).name).toBe("Carnet de recettes salées");

    await tabTo(page, `${changeButton("url")} button`);
    await page.keyboard.press("Enter");
    await page.keyboard.type("/tree");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, `${changeButton("url")} button`);
    await expect(toast(page)).toContainText(t("edit.saved.link"));

    // From « Hier » to its note, « Retirer ce jour » after the words, then the focus stays near.
    await page.getByTestId("project-yesterday").focus();
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveAccessibleName(/^Note du /u);
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("project-day-remove")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(entry(page, YESTERDAY)).toHaveCount(0);
    await expect(toast(page)).toContainText(t("codeProjects.toast.removed"));
    await expect(page.getByTestId("project-other-day")).toBeFocused();
    expect((await storedDay(page, day.id)).deletedAt).not.toBeNull();
  });
});
