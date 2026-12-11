import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { finishWorkout, rowAction, startFreeWorkout } from "./fitness-helpers";

test("redoes a workout from the history", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await finishWorkout(page);
  await page.goto("/fitness/history");
  await rowAction(
    page,
    page.getByTestId("fitness-history-row-menu").first(),
    "fitness-history-action-redo",
  );
  await expect(page).toHaveURL(/\/fitness\/workout\//);
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  await expect(page.getByTestId("fitness-workout-complete")).toBeVisible();
});

test("offers to resume when redoing while another workout is in progress", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await startFreeWorkout(page);
  await finishWorkout(page);
  // A second workout, left in progress.
  await startFreeWorkout(page);
  const inProgress = page.url();
  await page.goto("/fitness/history");
  const finished = page
    .getByTestId("fitness-history-row")
    .filter({ hasNot: page.getByText("En cours", { exact: true }) });
  await rowAction(
    page,
    finished.first().getByTestId("fitness-history-row-menu"),
    "fitness-history-action-redo",
  );
  const busy = page.getByTestId("fitness-busy-sheet");
  await expect(busy).toBeVisible();
  await busy.getByTestId("fitness-busy-resume").click();
  await expect(page).toHaveURL(inProgress);
  expect(pageErrors).toEqual([]);
});
