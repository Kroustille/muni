import { expect, test, type Page } from "@playwright/test";

import { dayNoteField, exerciseNames } from "../../src/domain/fitness/exercise-identity";
import {
  fitnessWorkoutLogToWire,
  type FitnessWorkoutLog,
  type LoggedExercise,
} from "../../src/domain/fitness/workout-log";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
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
  fieldNames,
  leaveField,
  loggedSquat,
  openField,
  outboxIds,
  seedBareWorkout,
  seedFullWorkout,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";

/**
 * 028 stage 6 (T2896): the title of a workout, and « Note du jour » of each exercise once it is
 * finished, are changed where they are read. The sets keep « Modifier » then « OK »: no gesture
 * here may cost one.
 */

const PAGE = '[data-testid="fitness-workout-editor"]';
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const squat = (page: Page) => page.getByTestId("fitness-exercise-block-squat-barre");
const mode = (page: Page, value: "live" | "read" | "edit") =>
  expect(page.locator(PAGE)).toHaveAttribute("data-mode", value);

const PUSH_UPS: LoggedExercise = {
  exerciseId: "pompes",
  nameFrSnapshot: "Pompes",
  sets: [{ reps: 15, done: true }],
};
const LIVE = { status: "in_progress", completedAt: null } as const;
const NOTED = loggedSquat({ note: "Dos droit." });
const [OF_SQUAT, OF_PUSH_UPS] = exerciseNames([NOTED, PUSH_UPS]).map(dayNoteField) as [
  string,
  string,
];

const stored = async (page: Page, id: string) =>
  (await storedRow<FitnessWorkoutLog>(page, "fitnessWorkoutLogs", id))!;
const exercises = async (page: Page, id: string) => (await stored(page, id)).loggedExercises;

async function openPage(page: Page, { id, title }: FitnessWorkoutLog): Promise<void> {
  await page.goto(`/fitness/workout/${id}`);
  await expect(heading(page)).toHaveText(title);
}

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device writes the row; this one asks for it until it is here. */
async function writeElsewhere(
  page: Page,
  workout: FitnessWorkoutLog,
  fields: readonly string[],
  here: () => Promise<void>,
): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const response = await page.request.post("/api/sync/fitness/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      workoutLogs: [
        {
          ...fitnessWorkoutLogToWire(workout),
          fields_updated_at: Object.fromEntries(fields.map((field) => [field, stamp])),
        },
      ],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await here();
  }).toPass();
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline: the title and the notes changed, emptied, undone; then « Modifier » keeps them", async ({
    page,
  }) => {
    await signInReady(page);
    const workout = await seedFullWorkout(page, { loggedExercises: [NOTED, PUSH_UPS] });
    const { id } = workout;
    await openPage(page, workout);
    await page.context().setOffline(true);
    expect(await fieldNames(page)).toEqual({ fields: ["title", OF_SQUAT], adds: [OF_PUSH_UPS] });

    await typeInField(page, "title", "  Jambes, lourd ");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    const renamed = await stored(page, id);
    expect(renamed.title).toBe("Jambes, lourd");
    expect(Object.keys(renamed.fieldsUpdatedAt)).toEqual(["title"]);
    await undoing(page, t("edit.saved.title"));
    await expect(heading(page)).toHaveText("Jambes");
    await typeInField(page, "title", " ");
    await leaveField(page, "enter");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));

    await typeInField(page, OF_PUSH_UPS, "Mains larges.\nCoudes serrés.");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("edit.added.dayNote"));
    const noted = { ...PUSH_UPS, note: "Mains larges.\nCoudes serrés." };
    expect(await exercises(page, id)).toEqual([NOTED, noted]);
    await typeInField(page, OF_SQUAT, "");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("edit.removed.dayNote"));
    await expect(page.locator(add(OF_SQUAT))).toBeVisible();
    expect(await exercises(page, id)).toEqual([loggedSquat(), noted]);

    // One way of editing at a time. « Annuler » of the note still pressed meanwhile: it is back.
    await page.getByTestId("fitness-workout-edit").tap();
    await mode(page, "edit");
    expect(await fieldNames(page)).toEqual({ fields: [], adds: [] });
    await heading(page).tap();
    await expect(input(page)).toHaveCount(0);
    await undo(page).tap();
    await expect(page.getByTestId("fitness-exercise-note").first()).toHaveText("Dos droit.");
    await squat(page).getByTestId("fitness-set-reps").first().fill("8");
    await page.getByTestId("fitness-workout-edit-done").tap();
    await mode(page, "read");
    const [first, second] = NOTED.sets;
    const corrected = { ...NOTED, sets: [{ ...first, reps: 8 }, second] };
    expect(await exercises(page, id)).toEqual([corrected, noted]);

    // « Annuler » of a deleted set, pressed after « OK ».
    await page.getByTestId("fitness-workout-edit").tap();
    await squat(page).getByTestId("fitness-set-menu").first().tap();
    await page.getByTestId("fitness-set-action-delete").tap();
    await expect(squat(page).getByTestId("fitness-set-row")).toHaveCount(1);
    await page.getByTestId("fitness-workout-edit-done").tap();
    await mode(page, "read");
    expect(await exercises(page, id)).toEqual([{ ...NOTED, sets: [second] }, noted]);
    await undo(page).tap();
    await expect(squat(page).getByTestId("fitness-set-row")).toHaveCount(2);
    await expect.poll(() => exercises(page, id)).toEqual([corrected, noted]);

    expect(await outboxIds(page, "fitnessWorkoutOutbox")).toEqual([id]);
    await page.context().setOffline(false);
  });

  test("a note and a title written elsewhere during « Modifier » stay; deleted there, it comes back", async ({
    page,
  }) => {
    await signInReady(page);
    const workout = await seedFullWorkout(page, { loggedExercises: [NOTED, PUSH_UPS] });
    const { id } = workout;
    await openPage(page, workout);
    await page.getByTestId("fitness-workout-edit").tap();
    await squat(page).getByTestId("fitness-set-reps").first().fill("8");
    const there = { ...NOTED, note: "Talons au sol." };
    const elsewhere = { ...workout, title: "Bas du corps", loggedExercises: [PUSH_UPS, there] };
    await writeElsewhere(page, elsewhere, ["title", "logged_exercises"], async () => {
      await expect(heading(page)).toHaveText("Bas du corps", { timeout: 1_000 });
    });
    await expect(squat(page).getByTestId("fitness-exercise-note")).toHaveText("Talons au sol.");
    await expect(squat(page).getByTestId("fitness-set-reps").first()).toHaveValue("8");
    await page.getByTestId("fitness-workout-edit-done").tap();
    await mode(page, "read");
    const [first, second] = NOTED.sets;
    const corrected = { ...there, sets: [{ ...first, reps: 8 }, second] };
    expect(await stored(page, id)).toMatchObject({
      title: "Bas du corps",
      loggedExercises: [corrected, PUSH_UPS],
    });

    await expect.poll(() => outboxIds(page, "fitnessWorkoutOutbox")).toEqual([]);
    const deletedAt = new Date().toISOString();
    await writeElsewhere(page, { ...workout, deletedAt }, ["deleted_at"], async () => {
      await expect(page.getByTestId("fitness-workout-gone")).toBeVisible({ timeout: 1_000 });
    });
    await page.getByTestId("edit-gone-restore").tap();
    await expect(heading(page)).toHaveText("Bas du corps");
    await expect(fieldBox(page, OF_SQUAT)).toContainText("Talons au sol.");
    expect(await stored(page, id)).toMatchObject({
      deletedAt: null,
      loggedExercises: [corrected, PUSH_UPS],
    });
  });

  test("during a séance: the title changes without costing a set, and never opens by accident", async ({
    page,
  }) => {
    await signInReady(page);
    const sets = Array.from({ length: 12 }, () => ({}));
    const workout = await seedBareWorkout(page, {
      ...LIVE,
      loggedExercises: [loggedSquat({ sets })],
    });
    const { id } = workout;
    await openPage(page, workout);
    await mode(page, "live");
    expect(await fieldNames(page)).toEqual({ fields: ["title"], adds: [] });
    await expect(page.getByTestId("edit-hint")).toHaveCount(0);
    const reps = squat(page).getByTestId("fitness-set-reps");

    // A set being typed, and a tap beside the title to put the keyboard away.
    await reps.first().fill("5");
    const words = (await heading(page).boundingBox())!;
    await page.touchscreen.tap(330, words.y + words.height / 2);
    await expect(input(page)).toHaveCount(0);
    // A finger that scrolls from the title.
    const touch = await page.context().newCDPSession(page);
    const from = { x: words.x + 20, y: words.y + words.height / 2 };
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: from.x, y }],
      });
    await send("touchStart", from.y);
    for (let step = 1; step <= 4; step += 1) await send("touchMove", from.y - step * 15);
    await send("touchEnd", 0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
    await expect(input(page)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));

    // The title typed right after a set, then left by a ✓: all three are kept.
    await reps.nth(1).fill("6");
    await typeInField(page, "title", "Jambes, lourd");
    await reps.nth(2).fill("7");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    await expect(heading(page)).toHaveText("Jambes, lourd");
    const typed = async () => (await exercises(page, id))[0]!.sets.map((set) => set.reps);
    await expect.poll(async () => (await typed()).slice(0, 3)).toEqual([5, 6, 7]);
    await undoing(page, t("edit.saved.title"));
    await expect.poll(async () => (await stored(page, id)).title).toBe("Jambes");
    expect((await typed()).slice(0, 3)).toEqual([5, 6, 7]);

    let failures = 0;
    page.on("console", (message) => {
      if (message.text().startsWith("Sport: workout not saved")) failures += 1;
    });
    // The device can't write: the line says so, and « Terminer » waits for the sets.
    await page.evaluate(() => {
      const { put } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function () {
        throw new DOMException("full", "QuotaExceededError");
      };
      Object.assign(window, { __repair: () => void (IDBObjectStore.prototype.put = put) });
    });
    await reps.nth(3).fill("8");
    const line = page.getByTestId("fitness-workout-save-failed");
    await expect(line).toBeVisible();
    const before = failures;
    await page.getByTestId("fitness-workout-complete").tap();
    await expect.poll(() => failures).toBeGreaterThan(before);
    await expect(line).toBeVisible();
    await mode(page, "live");
    await page.evaluate(() => (window as unknown as { __repair(): void }).__repair());
    await line.getByRole("button").tap();
    await expect(line).toHaveCount(0);
    expect((await typed()).slice(0, 4)).toEqual([5, 6, 7, 8]);

    // « Terminer » with the title open: the summary has it.
    await typeInField(page, "title", "Jambes, fini");
    await page.getByTestId("fitness-workout-complete").tap();
    await expect(page.getByTestId("fitness-finish-summary")).toContainText("Jambes, fini");
    expect(await stored(page, id)).toMatchObject({ title: "Jambes, fini", status: "completed" });
    expect((await typed()).slice(0, 4)).toEqual([5, 6, 7, 8]);
    await expect(page.getByTestId("celebration-toast")).toHaveCount(0);
  });

  test("axe in light and dark, 44 px targets, and whole at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page, { include: PAGE });
        await expectTargets(page, PAGE);
        await expectApart(page, where, PAGE);
      });
    };
    const long = loggedSquat({
      note: `Dos droit.\nhttps://exemple.test/${"chemin-tres-long-".repeat(5)}fin`,
    });
    const title = "Anticonstitutionnellement, jambes et bas du dos";
    const workout = await seedFullWorkout(page, { title, loggedExercises: [long, PUSH_UPS] });
    await openPage(page, workout);
    await check("read, with the hint");
    await openField(page, OF_SQUAT);
    await check("a note, open");
    await leaveField(page, "escape");

    const blur = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await blur();
    await setScreen(page, 320, 100);
    await expectWhole(page, "read, 320 px", PAGE);
    await setScreen(page, 320, 200);
    for (const field of ["title", OF_SQUAT, OF_PUSH_UPS]) {
      await expectWhole(page, `${field}, read`, PAGE);
      await expectApart(page, `${field}, read`, PAGE);
      await openField(page, field);
      await page.keyboard.type("Oh ! ");
      await expectWhole(page, `${field}, open`, PAGE);
      await expectApart(page, `${field}, open`, PAGE);
      await leaveField(page, "escape");
      await expect(toast(page)).toBeVisible();
      await undo(page).tap();
      await expect(toast(page)).toHaveCount(0);
      // Given the focus back, « Modifier … » is there for VoiceOver: neither seen nor touched.
      await blur();
    }
    await page.getByTestId("fitness-workout-edit").tap();
    await mode(page, "edit");
    await expectWhole(page, "« Modifier »", PAGE);
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: the title and a new note found, typed, left and undone", async ({
    page,
  }) => {
    await signInReady(page);
    const workout = await seedBareWorkout(page);
    await openPage(page, workout);

    await tabTo(page, button("title"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(", lourd");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("title"));
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect((await stored(page, workout.id)).title).toBe("Jambes, lourd");

    await tabTo(page, add(OF_SQUAT));
    await expect(page.locator(add(OF_SQUAT))).toHaveAccessibleName(
      "Ajouter : note du jour, Squat à la barre",
    );
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type("Dos droit.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button(OF_SQUAT));
    await expect(toast(page)).toContainText(t("edit.added.dayNote"));
    await tabTo(page, "[data-testid=undo-toast-action]");
    await page.keyboard.press("Enter");
    await expect(page.locator(add(OF_SQUAT))).toBeVisible();
    expect(await exercises(page, workout.id)).toEqual(workout.loggedExercises);
  });
});
