import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./list-helpers";
import { swipeRow } from "./list-row-helpers";
import {
  addSessionExercise,
  addWorkoutExercise,
  createSession,
  finishWorkout,
  readLocalTemplates,
  readLocalWorkouts,
  rowAction,
  startFreeWorkout,
  startSession,
  t,
} from "./fitness-helpers";

/** 019 US1: everything in Sport can be deleted, always with a way back (SC-001). */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const undo = (page: Page) =>
  page.getByTestId("undo-toast").getByRole("button", { name: t("action.undo") });
const sessionRow = (page: Page, title: string) =>
  page.getByTestId("fitness-session-row").filter({ hasText: title });

test("deletes a séance by swipe, from its menu and from its page, with undo", async ({ page }) => {
  await signIn(page);
  await createSession(page, "Jambes");
  await createSession(page, "Dos");

  await page.goto("/fitness/sessions");
  await swipeRow(sessionRow(page, "Jambes"), "left");
  await expect(sessionRow(page, "Jambes")).toHaveCount(0);
  await undo(page).click();
  await expect(sessionRow(page, "Jambes")).toBeVisible();

  await rowAction(
    page,
    sessionRow(page, "Dos").getByTestId("fitness-session-row-menu"),
    "fitness-session-action-delete",
  );
  await expect(sessionRow(page, "Dos")).toHaveCount(0);

  // From the séance page: back to the list; undo brings the séance page back.
  await sessionRow(page, "Jambes").getByRole("link").click();
  await expect(page.getByTestId("fitness-session-title")).toHaveValue("Jambes");
  const sessionPage = page.url();
  await rowAction(page, page.getByTestId("fitness-session-menu"), "fitness-session-action-delete");
  await expect(page).toHaveURL(/\/fitness\/sessions$/);
  await expect(sessionRow(page, "Jambes")).toHaveCount(0);
  await undo(page).click();
  await expect(page).toHaveURL(sessionPage);
  await expect(page.getByTestId("fitness-session-title")).toHaveValue("Jambes");
  await expect
    .poll(async () =>
      (await readLocalTemplates(page)).map((row) => [row.title, row.deletedAt === null]),
    )
    .toEqual(
      expect.arrayContaining([
        ["Jambes", true],
        ["Dos", false],
      ]),
    );
});

test("deletes an in-progress séance from the workout page, then Commencer works", async ({
  page,
}) => {
  await signIn(page);
  const id = await createSession(page, "Haut");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await startSession(page);
  await rowAction(page, page.getByTestId("fitness-workout-menu"), "fitness-workout-action-delete");
  await expect(page).toHaveURL(/\/fitness$/);
  await expect(page.getByTestId("fitness-resume-card")).toHaveCount(0);
  await page.getByTestId(`fitness-start-session-${id}`).click();
  await expect(page.getByTestId("fitness-busy-sheet")).toHaveCount(0);
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  const workouts = await readLocalWorkouts(page);
  expect(workouts.filter((w) => w.deletedAt === null)).toHaveLength(1);
});

test("deletes a finished workout from its page and from the history menu", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await finishWorkout(page);
  await startFreeWorkout(page);
  await finishWorkout(page);
  await page.goto("/fitness/history");
  const rows = page.getByTestId("fitness-history-row");
  await expect(rows).toHaveCount(2);

  await rowAction(
    page,
    rows.first().getByTestId("fitness-history-row-menu"),
    "fitness-history-action-delete",
  );
  await expect(rows).toHaveCount(1);

  await rows.first().getByRole("link").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "read");
  await rowAction(page, page.getByTestId("fitness-workout-menu"), "fitness-workout-action-delete");
  await expect(page).toHaveURL(/\/fitness$/);
  await undo(page).click();
  await expect(page).toHaveURL(/\/fitness\/workout\//);
  await page.goto("/fitness/history");
  await expect(rows).toHaveCount(1);
});

test("removes a planned séance from the home, with undo", async ({ page }) => {
  await signIn(page);
  await createSession(page, "Mobilité");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await rowAction(page, page.getByTestId("fitness-session-menu"), "fitness-session-action-plan");
  await page
    .getByTestId("fitness-plan-sheet")
    .getByRole("button", { name: t("fitness.planned.tomorrow") })
    .click();
  await page.getByTestId("fitness-plan-confirm").click();
  await expect(page.getByTestId("fitness-session-upcoming")).toContainText(
    t("fitness.planned.tomorrow"),
  );

  await page.goto("/fitness");
  const planned = page.getByTestId("fitness-planned-row");
  await expect(planned).toHaveCount(1);
  await rowAction(
    page,
    planned.getByTestId("fitness-planned-menu"),
    "fitness-planned-action-remove",
  );
  await expect(planned).toHaveCount(0);
  await undo(page).click();
  await expect(planned).toHaveCount(1);
});

test("deletes a set with undo, moves and removes an exercise", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await addWorkoutExercise(page, "squat", /^Squat à la barre$/i);
  const squat = page.getByTestId("fitness-exercise-block-squat-barre");
  await squat.getByTestId("fitness-set-reps").first().fill("5");
  await squat.getByTestId("fitness-add-set").click();
  await squat.getByTestId("fitness-set-reps").nth(1).fill("6");
  await squat.getByTestId("fitness-add-set").click();
  await squat.getByTestId("fitness-set-reps").nth(2).fill("7");

  // Delete the middle set: the last one becomes set 2.
  await rowAction(page, squat.getByTestId("fitness-set-menu").nth(1), "fitness-set-action-delete");
  await expect(squat.getByTestId("fitness-set-reps")).toHaveCount(2);
  await expect(squat.getByTestId("fitness-set-menu").nth(1)).toHaveText("2");
  await expect(squat.getByTestId("fitness-set-reps").nth(1)).toHaveValue("7");
  await undo(page).click();
  await expect(squat.getByTestId("fitness-set-reps")).toHaveCount(3);
  await expect(squat.getByTestId("fitness-set-reps").nth(1)).toHaveValue("6");

  // A second exercise, moved up, then the first one removed (with undo).
  await addWorkoutExercise(page, "pompes", /^Pompes$/i);
  const blocks = page.locator('[data-testid^="fitness-exercise-block-"]');
  await expect(blocks).toHaveCount(2);
  await rowAction(
    page,
    page.getByTestId("fitness-exercise-block-pompes").getByTestId("fitness-exercise-menu"),
    "fitness-exercise-action-up",
  );
  await expect(blocks.first()).toHaveAttribute("data-testid", "fitness-exercise-block-pompes");
  await rowAction(
    page,
    squat.getByTestId("fitness-exercise-menu"),
    "fitness-exercise-action-remove",
  );
  await expect(blocks).toHaveCount(1);
  await undo(page).click();
  await expect(blocks).toHaveCount(2);
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises.map((e) => e.exerciseId))
    .toEqual(["pompes", "squat-barre"]);
});

test("Modifier changes a finished workout's weight and date", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await addWorkoutExercise(page, "squat", /^Squat à la barre$/i);
  const squat = page.getByTestId("fitness-exercise-block-squat-barre");
  await squat.getByTestId("fitness-set-reps").fill("5");
  await squat.getByTestId("fitness-set-charge").fill("80");
  await finishWorkout(page);
  const url = page.url();

  await page.goto(url);
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "read");
  await expect(squat.getByTestId("fitness-set-charge")).toHaveAttribute("readonly", "");
  await page.getByTestId("fitness-workout-edit").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "edit");
  await squat.getByTestId("fitness-set-charge").fill("85");
  const day = await page.getByTestId("fitness-workout-edit-date").inputValue();
  const earlier = new Date(`${day}T12:00:00`);
  earlier.setDate(earlier.getDate() - 2);
  const earlierKey = `${earlier.getFullYear()}-${String(earlier.getMonth() + 1).padStart(2, "0")}-${String(earlier.getDate()).padStart(2, "0")}`;
  await page.getByTestId("fitness-workout-edit-date").fill(earlierKey);
  await page.getByTestId("fitness-workout-edit-done").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "read");

  await expect
    .poll(async () => {
      const [workout] = await readLocalWorkouts(page);
      return [
        (workout as unknown as { calendarDate: string }).calendarDate,
        workout?.loggedExercises[0]?.sets[0]?.chargeKg,
      ];
    })
    .toEqual([earlierKey, 85]);
  await page.goto("/fitness/history");
  await expect(page.getByTestId("fitness-history-row")).toHaveCount(1);
});

test("a séance deleted offline is gone on another device once back online", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  await createSession(page, "Hors ligne");
  const other = await browser.newContext({ storageState: await context.storageState() });
  const second = await other.newPage();
  const rowsOnSecond = async () => {
    await second.goto("/fitness/sessions");
    await expect(second.getByTestId("fitness-session-list-page")).toBeVisible();
    return sessionRow(second, "Hors ligne").count();
  };
  await expect.poll(rowsOnSecond, { timeout: 20_000, intervals: [1_000] }).toBe(1);

  await page.goto("/fitness/sessions");
  await expect(sessionRow(page, "Hors ligne")).toBeVisible();
  await context.setOffline(true);
  await rowAction(
    page,
    sessionRow(page, "Hors ligne").getByTestId("fitness-session-row-menu"),
    "fitness-session-action-delete",
  );
  await expect(sessionRow(page, "Hors ligne")).toHaveCount(0);
  await context.setOffline(false);

  await expect.poll(rowsOnSecond, { timeout: 20_000, intervals: [1_000] }).toBe(0);
  await other.close();
});
