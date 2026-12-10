import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { seedFitnessSessionLibrary } from "./fitness-helpers";

test("duplicates workout from history", async ({ page }) => {
  await signIn(page);
  await seedFitnessSessionLibrary(page, "Dup");
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await page.getByTestId("fitness-workout-complete").click();
  // Duplicating is refused while a workout is in progress. The finished notice shows once
  // the completion is written; reloading the app before that would abort the write.
  await expect(page.getByTestId("fitness-workout-finished")).toBeVisible();
  await page.goto("/fitness/history");
  await page
    .getByRole("button", { name: /Dupliquer/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/fitness\/workout\//);
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();
  await expect(page.getByTestId("fitness-workout-complete")).toBeVisible();
});

test("explains why a workout cannot be duplicated while another is in progress", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await seedFitnessSessionLibrary(page, "Dup en cours");
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await page.getByTestId("fitness-workout-complete").click();
  await expect(page.getByTestId("fitness-workout-finished")).toBeVisible();
  // A second workout, left in progress: duplicating the first one is refused.
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await expect(page.getByTestId("fitness-workout-complete")).toBeVisible();
  await page.goto("/fitness/history");
  await page
    .getByRole("button", { name: /Dupliquer/i })
    .first()
    .click();
  await expect(page.getByText("Une séance est déjà en cours.", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/fitness\/history$/);
  expect(pageErrors).toEqual([]);
});
