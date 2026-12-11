import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { addWorkoutExercise, readLocalWorkouts, startFreeWorkout } from "./fitness-helpers";

test("logs sets offline", async ({ page, context }) => {
  await signIn(page);
  await startFreeWorkout(page);
  // Go offline only once the editor has loaded: offline route changes are not
  // supported yet (the service worker does not cache route data).
  await context.setOffline(true);
  await addWorkoutExercise(page, "deadlift", /Soulevé de terre/i);
  const block = page.getByTestId("fitness-exercise-block-souleve-de-terre");
  await block.getByTestId("fitness-set-reps").fill("8");
  await block.getByTestId("fitness-set-charge").fill("100");
  await expect(block.getByTestId("fitness-set-done")).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises[0]?.sets[0])
    .toMatchObject({ reps: 8, chargeKg: 100, done: true });
  await context.setOffline(false);
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();
});

test("shows duration-first inputs for cardio exercise", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await addWorkoutExercise(page, "course", /Course à pied/i);
  const block = page.getByTestId("fitness-exercise-block-course-footing");
  await expect(block.getByTestId("fitness-set-duration")).toBeVisible();
  await expect(block.getByTestId("fitness-set-reps")).toHaveCount(0);
  await expect(block.getByTestId("fitness-set-charge")).toHaveCount(0);
});
