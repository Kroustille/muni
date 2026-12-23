import { expect, test, type Page } from "@playwright/test";

import {
  fitnessScheduledSessionToWire,
  type FitnessScheduledSession,
} from "../../src/domain/fitness/scheduled-session";
import {
  fitnessSessionTemplateToWire,
  SESSION_TEMPLATE_TITLE_MAX,
  type FitnessSessionTemplate,
} from "../../src/domain/fitness/session-template";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  killAndReopen,
  leaveField,
  openField,
  outboxIds,
  seedBareSession,
  seedFullSession,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { addSessionExercise, readLocalWorkouts } from "./fitness-helpers";
import { parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 stage 6 (T2895): a séance's title is changed where it is read, and saved when it is left.
 * An exercise keeps the sheet of its target and note.
 */

const PAGE = "[data-testid=fitness-session-page]";
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const exercises = (page: Page) => page.getByTestId("fitness-session-exercise-open");
const sheet = (page: Page) => page.getByTestId("fitness-target-sheet");
const note = (page: Page) => sheet(page).getByTestId("fitness-target-note");

const stored = async (page: Page, id: string) =>
  (await storedRow<FitnessSessionTemplate>(page, "fitnessSessionTemplates", id))!;

async function openPage(page: Page, { id, title }: FitnessSessionTemplate): Promise<void> {
  await page.goto(`/fitness/sessions/${id}`);
  await expect(heading(page)).toHaveText(title);
}

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device writes them; this one asks for a sync until they are here. */
async function writeElsewhere(
  page: Page,
  rows: { templates?: FitnessSessionTemplate[]; scheduled?: FitnessScheduledSession[] },
  fields: readonly string[],
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const fields_updated_at = Object.fromEntries(fields.map((field) => [field, stamp]));
  const response = await page.request.post("/api/sync/fitness/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      sessionTemplates: (rows.templates ?? []).map((row) => ({
        ...fitnessSessionTemplateToWire(row),
        fields_updated_at,
      })),
      scheduledSessions: (rows.scheduled ?? []).map((row) => ({
        ...fitnessScheduledSessionToWire(row),
        fields_updated_at,
      })),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const ids = [
    ...(rows.templates ?? []).map(({ id }) => ["fitnessSessionTemplates", id] as const),
    ...(rows.scheduled ?? []).map(({ id }) => ["fitnessScheduledSessions", id] as const),
  ];
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      const here = await Promise.all(
        ids.map(([store, id]) =>
          storedRow<{ id: string; fieldsUpdatedAt: Record<string, string> }>(page, store, id),
        ),
      );
      return here.every((row) => Object.values(row?.fieldsUpdatedAt ?? {}).includes(stamp));
    })
    .toBe(true);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline: the title changed, undone, never blank nor cut; an exercise's note survives every way out", async ({
    page,
  }) => {
    await signInReady(page);
    const seance = await seedFullSession(page);
    const { id, templateExercises } = seance;
    await openPage(page, seance);
    // « Commencer », at the end, opens a page from the worker.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);

    await typeInField(page, "title", "  Dos et bras ");
    expect((await stored(page, id)).title).toBe("Haut du corps");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    const renamed = await stored(page, id);
    expect(renamed).toMatchObject({ title: "Dos et bras", templateExercises });
    expect(Object.keys(renamed.fieldsUpdatedAt)).toEqual(["title"]);
    await undoing(page, t("edit.saved.title"));
    await expect(heading(page)).toHaveText("Haut du corps");

    await typeInField(page, "title", "   ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
    await expect(heading(page)).toHaveText("Haut du corps");
    const long = "a".repeat(SESSION_TEMPLATE_TITLE_MAX + 1);
    await typeInField(page, "title", long);
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("fitness.sessions.titleTooLong"));
    await expect(input(page)).toHaveValue(long);
    await page.getByTestId("edit-revert").click();
    await leaveField(page, "enter");
    await expect(input(page)).toHaveCount(0);

    // Closed with Échap, beside a number that doesn't read: the note is kept, the target too.
    await exercises(page).first().tap();
    await sheet(page).getByTestId("fitness-target-sets").fill("8,5");
    await note(page).fill("Lentement.");
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(exercises(page).first()).toContainText("Lentement.");
    const [bench, pushUps] = templateExercises;
    expect((await stored(page, id)).templateExercises).toEqual([
      { ...bench, notes: "Lentement." },
      pushUps,
    ]);

    // An exercise added with the title still open: both stay.
    await typeInField(page, "title", "Dos");
    await addSessionExercise(page, "planche", /^Planche$/i);
    await expect.poll(async () => (await stored(page, id)).title).toBe("Dos");
    expect((await stored(page, id)).templateExercises).toHaveLength(3);
    expect(await outboxIds(page, "fitnessSessionTemplateOutbox")).toEqual([id]);

    // Started right after the typing, still offline: the workout has the new title.
    await typeInField(page, "title", "Dos et bras");
    await page.getByTestId("fitness-session-start").tap();
    await expect(page).toHaveURL(/\/fitness\/workout\//u);
    await expect(heading(page)).toHaveText("Dos et bras");
    expect((await readLocalWorkouts(page)).map((row) => row.title)).toEqual(["Dos et bras"]);
    await page.context().setOffline(false);
  });

  test("killed while the title is typed: it is there at the next opening", async ({ page }) => {
    await signInReady(page);
    const seance = await seedBareSession(page);
    await openPage(page, seance);
    await typeInField(page, "title", "Mobilité douce");
    // The copy is at most one second old (FR-024).
    await expect
      .poll(() => page.evaluate(() => JSON.stringify({ ...localStorage })))
      .toContain("Mobilité douce");
    const next = await killAndReopen(page);
    await expect(heading(next)).toHaveText("Mobilité douce");
    await undoing(next, t("edit.found.saved"));
    await expect(heading(next)).toHaveText("Haut du corps");
  });

  test("changed on another device: the page follows, an open sheet keeps its exercise, and « Restaurer » brings all of it back", async ({
    page,
  }) => {
    await signInReady(page);
    const seance = await seedFullSession(page);
    const { id } = seance;
    const [bench, pushUps] = seance.templateExercises as [
      FitnessSessionTemplate["templateExercises"][number],
      FitnessSessionTemplate["templateExercises"][number],
    ];
    const planned: FitnessScheduledSession = {
      id: crypto.randomUUID(),
      calendarDate: parisDateKey(3),
      sessionTemplateId: id,
      sortOrder: 0,
      titleSnapshot: null,
      templateExercisesSnapshot: null,
      deletedAt: null,
      fieldsUpdatedAt: {},
    };
    await seedLocal(page, { fitnessScheduledSessions: [planned] });
    await openPage(page, seance);
    await expect(page.getByTestId("fitness-session-unplan")).toHaveCount(1);

    // The order changes under the open sheet: the note goes to the exercise it was typed for.
    await exercises(page).first().tap();
    await note(page).fill("Lentement.");
    const there = { ...seance, title: "Pecs", templateExercises: [pushUps, bench] };
    await writeElsewhere(page, { templates: [there] }, ["title", "template_exercises"]);
    await expect(note(page)).toHaveValue("Lentement.");
    await sheet(page).getByTestId("fitness-target-done").tap();
    await expect(heading(page)).toHaveText("Pecs");
    await expect(exercises(page).last()).toContainText("Lentement.");
    expect((await stored(page, id)).templateExercises).toEqual([
      pushUps,
      { ...bench, notes: "Lentement." },
    ]);

    // Deleted there with its date, while the title is typed: the words stay, and come back with it.
    await typeInField(page, "title", "Pecs et dos");
    const deletedAt = new Date().toISOString();
    await writeElsewhere(
      page,
      { templates: [{ ...there, deletedAt }], scheduled: [{ ...planned, deletedAt }] },
      ["deleted_at"],
    );
    await expect(input(page)).toHaveValue("Pecs et dos");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-gone")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(heading(page)).toHaveText("Pecs et dos");
    await expect(page.getByTestId("fitness-session-unplan")).toHaveCount(1);
    await expect.poll(async () => (await stored(page, id)).title).toBe("Pecs et dos");
    expect((await stored(page, id)).deletedAt).toBeNull();
  });

  test("axe in light and dark, 44 px targets, and whole at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        await expectApart(page, where, PAGE);
      });
    };
    const title = "Anticonstitutionnellement, haut du corps";
    const seance = await seedFullSession(page, { title });
    await openPage(page, seance);
    await check("read, with the hint");
    await openField(page, "title");
    await check("the title, open");
    await leaveField(page, "escape");

    // Given the focus back, « Modifier … » is there for VoiceOver: neither seen nor touched.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await setScreen(page, 320, 200);
    await expectWhole(page, "read", PAGE);
    await expectApart(page, "read", PAGE);
    await openField(page, "title");
    await page.keyboard.type("Oh ! ");
    await expectWhole(page, "open", PAGE);
    await expectApart(page, "open", PAGE);
    await leaveField(page, "escape");
    await expect(toast(page)).toBeVisible();
    await expectWhole(page, "toast", PAGE);
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: the title found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    const seance = await seedFullSession(page);
    await openPage(page, seance);
    await tabTo(page, button("title"));
    await expect(page.locator(button("title"))).toHaveAccessibleName("Modifier le titre");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type(", lourd");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("title"));
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect((await stored(page, seance.id)).title).toBe("Haut du corps, lourd");
    await tabTo(page, "[data-testid=undo-toast-action]");
    await page.keyboard.press("Enter");
    await expect(toast(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(page, seance.id)).title).toBe("Haut du corps");
    await expect(heading(page)).toHaveText("Haut du corps");
  });
});
