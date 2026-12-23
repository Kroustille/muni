import { expect, test, type Page } from "@playwright/test";

import {
  EXERCISE_NOTES_MAX,
  EXERCISE_TITLE_MAX,
  practiceExerciseToWire,
  type PracticeExercise,
} from "../../src/domain/practice-exercise";
import {
  practiceInstrumentToWire,
  type PracticeInstrument,
} from "../../src/domain/practice-instrument";
import type { PracticeLog } from "../../src/domain/practice-log";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldBox,
  leaveField,
  openField,
  outboxIds,
  readStore,
  seedBareExercise,
  seedFullExercise,
  seedInstrument,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 stage 5 (T2890): a music exercise's title, notes and instrument are changed where they are
 * read. Its days of practice stay as they are, and their notes follow its title.
 */

const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const days = (page: Page) => page.locator('[data-testid^="exercise-history-2"]');
const chip = (page: Page, name: string) =>
  page.getByTestId("edit-option").filter({ hasText: name });

const stored = async (page: Page, id: string) =>
  (await storedRow<PracticeExercise>(page, "musicPracticeExercises", id))!;
const storedLogs = async (page: Page) =>
  (await readStore(page, "musicPracticeLogs", "rows")) as PracticeLog[];

async function openPage(page: Page, { id, title }: PracticeExercise): Promise<void> {
  await page.goto(`/music-practice/apprentissage/exercises/${id}`);
  await expect(heading(page)).toHaveText(title);
}

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** A day of practice with a note, as « + note » stores it. */
const practised = ({ id, title }: PracticeExercise, instrumentId: string | null): PracticeLog => ({
  id: crypto.randomUUID(),
  practicedAt: parisDateKey(-1),
  practiceKind: "structured",
  instrumentId,
  exerciseIds: [id],
  learningPieceId: null,
  durationMinutes: null,
  notes: `${title} : essayé en dorien`,
  deletedAt: null,
  fieldsUpdatedAt: {},
});

/** Another device writes them; this one receives them with its next sync. */
async function writeElsewhere(
  page: Page,
  rows: { exercises?: PracticeExercise[]; instruments?: PracticeInstrument[] },
  field: string,
): Promise<void> {
  const fields_updated_at = { [field]: `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028` };
  const response = await page.request.post("/api/sync/music-practice/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      exercises: (rows.exercises ?? []).map((row) => ({
        ...practiceExerciseToWire(row),
        fields_updated_at,
      })),
      instruments: (rows.instruments ?? []).map((row) => ({
        ...practiceInstrumentToWire(row),
        fields_updated_at,
      })),
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline: each field changed, emptied and undone; the days of practice don't move", async ({
    page,
  }) => {
    await signInReady(page);
    const piano = await seedInstrument(page, "Piano");
    const { exercise, instrument } = await seedFullExercise(page);
    const log = practised(exercise, instrument.id);
    await seedLocal(page, { musicPracticeLogs: [log] });
    await openPage(page, exercise);
    await page.context().setOffline(true);
    const { id, notes } = exercise;

    await typeInField(page, "title", "  Arpèges mineurs ");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    await expect(heading(page)).toHaveText("Arpèges mineurs");
    const renamed = await stored(page, id);
    expect(renamed).toMatchObject({ title: "Arpèges mineurs", notes, instrumentId: instrument.id });
    expect(Object.keys(renamed.fieldsUpdatedAt)).toEqual(["title"]);
    // The note of the day goes with its exercise.
    await expect(days(page)).toContainText("essayé en dorien");
    expect((await storedLogs(page)).map((row) => row.notes)).toEqual([
      "Arpèges mineurs : essayé en dorien",
    ]);
    await undoing(page, t("edit.saved.title"));
    await expect(heading(page)).toHaveText("Arpèges");
    await expect(days(page)).toContainText("essayé en dorien");
    const { fieldsUpdatedAt: _stamps, ...day } = (await storedLogs(page))[0]!;
    expect({ ...day, fieldsUpdatedAt: {} }).toEqual(log);

    await openField(page, "notes");
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("À 90.");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.saved.notes"));
    expect((await stored(page, id)).notes).toBe(`${notes}\nÀ 90.`);
    await undoing(page, t("musicPractice.exercise.edit.saved.notes"));
    await typeInField(page, "notes", " \n ");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.removed.notes"));
    await expect(page.locator(add("notes"))).toBeVisible();
    expect((await stored(page, id)).notes).toBeNull();
    await undoing(page, t("musicPractice.exercise.edit.removed.notes"));

    // Two taps: the instrument, then another one; a tap on its own removes it.
    await openField(page, "instrument");
    await expect(chip(page, "Guitare")).toHaveAttribute("aria-pressed", "true");
    await chip(page, "Piano").tap();
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.saved.instrument"));
    await expect(fieldBox(page, "instrument")).toContainText("Piano");
    expect((await stored(page, id)).instrumentId).toBe(piano.id);
    await undoing(page, t("musicPractice.exercise.edit.saved.instrument"));
    await openField(page, "instrument");
    await chip(page, "Guitare").tap();
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.removed.instrument"));
    await expect(page.locator(add("instrument"))).toBeVisible();
    expect((await stored(page, id)).instrumentId).toBeNull();
    await undoing(page, t("musicPractice.exercise.edit.removed.instrument"));
    await expect(fieldBox(page, "instrument")).toContainText("Guitare");

    expect(await stored(page, id)).toMatchObject({
      title: "Arpèges",
      notes,
      instrumentId: instrument.id,
    });
    expect(await outboxIds(page, "musicPracticeExerciseOutbox")).toEqual([id]);
    await expect(days(page)).toHaveCount(1);
    await expect(page.getByTestId("exercise-practised-today")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(await storedLogs(page)).toHaveLength(1);

    // The page works as before: today counts, on the exercise's instrument.
    await page.getByTestId("exercise-practised-today").tap();
    await expect(days(page)).toHaveCount(2);
    expect((await storedLogs(page)).map((row) => row.instrumentId)).toEqual([
      instrument.id,
      instrument.id,
    ]);
    await page.context().setOffline(false);
  });

  test("a bare page: never without a title, nothing cut, and a « + » for each empty field", async ({
    page,
  }) => {
    await signInReady(page);
    const exercise = await seedBareExercise(page);
    const { id } = exercise;
    await openPage(page, exercise);
    // No instrument yet: nothing to choose.
    await expect(page.getByTestId("edit-add")).toHaveText([t("musicPractice.exercise.notes")]);

    await typeInField(page, "title", "   ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
    await expect(heading(page)).toHaveText("Arpèges");
    const long = "a".repeat(EXERCISE_TITLE_MAX + 1);
    await typeInField(page, "title", long);
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("validation.titleTooLong"));
    await expect(input(page)).toHaveValue(long);
    await page.getByTestId("edit-revert").click();
    await leaveField(page, "enter");
    await expect(input(page)).toHaveCount(0);

    await openField(page, "notes");
    await input(page).fill("b".repeat(EXERCISE_NOTES_MAX + 1));
    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-message")).toHaveText(
      t("musicPractice.exercise.notesTooLong"),
    );
    await input(page).fill("Lentement.");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.added.notes"));

    // Added on another device, the instrument can be chosen at once.
    const violon: PracticeInstrument = {
      id: crypto.randomUUID(),
      name: "Violon",
      notes: null,
      deletedAt: null,
      fieldsUpdatedAt: {},
    };
    await writeElsewhere(page, { instruments: [violon] }, "name");
    await openField(page, "instrument");
    await chip(page, "Violon").tap();
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.added.instrument"));
    expect(await stored(page, id)).toMatchObject({
      title: "Arpèges",
      notes: "Lentement.",
      instrumentId: violon.id,
    });
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);

    // Renamed, then removed there: the page follows.
    await writeElsewhere(page, { instruments: [{ ...violon, name: "Alto" }] }, "name");
    await expect(fieldBox(page, "instrument")).toContainText("Alto");
    const deletedAt = new Date().toISOString();
    await writeElsewhere(page, { instruments: [{ ...violon, deletedAt }] }, "deleted_at");
    await expect(fieldBox(page, "instrument")).toHaveCount(0);
    await expect(page.getByTestId("edit-settings")).toHaveCount(0);

    // The exercise deleted there: the page says so, and brings it back.
    await expect.poll(() => outboxIds(page, "musicPracticeExerciseOutbox")).toEqual([]);
    await writeElsewhere(page, { exercises: [{ ...exercise, deletedAt }] }, "deleted_at");
    await expect(page.getByTestId("exercise-gone")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(heading(page)).toHaveText("Arpèges");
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
        await expectApart(page, where);
      });
    };
    await seedInstrument(page, "Clavecin bien tempéré");
    const { exercise, instrument } = await seedFullExercise(page, {
      title: "Anticonstitutionnellement, gammes chromatiques",
      notes: `Positions 5 et 8.\nhttps://exemple.test/${"chemin-tres-long-".repeat(5)}fin`,
    });
    await seedLocal(page, { musicPracticeLogs: [practised(exercise, instrument.id)] });
    await openPage(page, exercise);
    await check("read, with the hint");
    await openField(page, "notes");
    await check("the notes, open");
    await leaveField(page, "escape");
    await openField(page, "instrument");
    await check("the instrument, open");
    await page.keyboard.press("Escape");

    await setScreen(page, 320, 200);
    for (const field of ["title", "notes", "instrument"]) {
      await expectWhole(page, `${field}, read`);
      await expectApart(page, `${field}, read`);
      await openField(page, field);
      if (field === "instrument") await expect(chip(page, "Clavecin")).toBeVisible();
      else await page.keyboard.type("Oh ! ");
      await expectWhole(page, `${field}, open`);
      await expectApart(page, `${field}, open`);
      if (field === "instrument") await chip(page, "Guitare").tap();
      else await leaveField(page, "escape");
      await expect(toast(page)).toBeVisible();
      await expectWhole(page, `${field}, toast`);
      await undo(page).tap();
      await expect(toast(page)).toHaveCount(0);
      // Given the focus back, « Modifier … » is there for VoiceOver: neither seen nor touched.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    }
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: each field found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    const { exercise, instrument } = await seedFullExercise(page, { notes: null });
    const { id } = exercise;
    await openPage(page, exercise);
    const undoWithKeys = async () => {
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect(toast(page)).toHaveCount(0);
      await expect
        .poll(() => stored(page, id))
        .toMatchObject({
          title: "Arpèges",
          notes: null,
          instrumentId: instrument.id,
        });
    };

    await tabTo(page, button("title"));
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type(" mineurs");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("title"));
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect((await stored(page, id)).title).toBe("Arpèges mineurs");
    await undoWithKeys();

    await tabTo(page, add("notes"));
    await expect(page.locator(add("notes"))).toHaveAccessibleName("Ajouter : notes");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type("Lentement.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("notes"));
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.added.notes"));
    await undoWithKeys();

    await tabTo(page, button("instrument"));
    await expect(page.locator(button("instrument"))).toHaveAccessibleName(
      "Modifier l'instrument : Guitare",
    );
    await page.keyboard.press("Enter");
    await expect(chip(page, "Guitare")).toBeFocused();
    await page.keyboard.press("Enter");
    await expectFocusOn(page, add("instrument"));
    await expect(toast(page)).toContainText(t("musicPractice.exercise.edit.removed.instrument"));
    await undoWithKeys();

    await openPage(page, exercise);
    await expectVisibleFocus(page, { include: "main" });
  });
});
