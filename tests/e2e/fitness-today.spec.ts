import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  finishWorkout,
  rowAction,
  startFreeWorkout,
} from "./fitness-helpers";

test.describe("fitness today", () => {
  test("starts a free workout and completes it", async ({ page }) => {
    await signIn(page);
    await startFreeWorkout(page);
    await finishWorkout(page);
    await page.getByTestId("fitness-finish-back").click();
    await expect(page).toHaveURL(/\/fitness$/);
  });

  test("starts a séance from Tes séances", async ({ page }) => {
    await signIn(page);
    const id = await createSession(page, "Picker séance");
    // An empty séance has nothing to start: Commencer waits for a first exercise.
    await addSessionExercise(page, "pompes", /^Pompes$/i);
    await page.goto("/fitness");
    await page.getByTestId(`fitness-start-session-${id}`).click();
    await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
    await expect(page.getByTestId("fitness-workout-title")).toHaveText("Picker séance");
  });

  test("deletes an in-progress workout, then the home starts a new one", async ({ page }) => {
    await signIn(page);
    await startFreeWorkout(page);
    await rowAction(
      page,
      page.getByTestId("fitness-workout-menu"),
      "fitness-workout-action-delete",
    );
    await expect(page).toHaveURL(/\/fitness$/);
    await expect(page.getByTestId("fitness-home")).toBeVisible();
    await expect(page.getByTestId("fitness-resume-card")).toHaveCount(0);
    await page.getByTestId("fitness-free-workout").click();
    await expect(page.getByTestId("fitness-busy-sheet")).toHaveCount(0);
    await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  });
});
