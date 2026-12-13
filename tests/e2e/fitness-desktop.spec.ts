import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  finishWorkout,
  planSession,
  setRowTarget,
  t,
  tPlural,
  weekDayCells,
} from "./fitness-helpers";

/** 019 T1972: a desktop smoke of the Sport area at 1280 px (every other 019 spec is on a phone). */

test.use({ viewport: { width: 1280, height: 800 } });

test("desktop: plan a séance today, start it, finish it, see the week and the curve", async ({
  page,
}) => {
  await signIn(page);
  await createSession(page, "Jambes");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await setRowTarget(page, 0, { sets: 2, reps: "5", load: "80" });
  await planSession(page, "today");

  await page.goto("/fitness");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The page keeps a readable measure on a wide screen.
  expect((await page.getByTestId("fitness-home").boundingBox())!.width).toBeLessThan(1000);
  await expect(weekDayCells(page)).toHaveCount(7);
  await expect(weekDayCells(page, "planned")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page, { include: '[data-testid="fitness-home"]' });

  await expect(page.getByTestId("fitness-today-planned")).toContainText("Jambes");
  await page.getByTestId("fitness-start-session").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  for (const done of await page.getByTestId("fitness-set-done").all()) await done.click();
  await finishWorkout(page);
  await page.getByTestId("fitness-finish-back").click();

  await expect(page.getByTestId("fitness-home")).toBeVisible();
  await expect(weekDayCells(page, "done")).toHaveCount(1);
  await expect(page.getByTestId("fitness-week-count")).toHaveText(
    tPlural("fitness.home.weekCount", 1),
  );

  await page.goto("/fitness/exercises/squat-barre/progression");
  await expect(page.getByTestId("fitness-progression")).toBeVisible();
  // One séance so far: the page says the curve starts with the next one.
  await expect(page.getByTestId("fitness-progression-chart-empty")).toHaveText(
    t("fitness.progression.empty"),
  );
});
