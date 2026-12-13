import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  expectTouchFriendly,
  finishWorkout,
  setRowTarget,
  startSession,
  t,
} from "./fitness-helpers";

/** 015 T1526: a finished workout's « Liés », with « Créer un souvenir » (shared 016 LinkedSection). */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("a finished workout's Liés: « Créer un souvenir » links it, and the souvenir shows there", async ({
  page,
}) => {
  await signIn(page);
  await createSession(page, "Jambes");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await setRowTarget(page, 0, { sets: 1, reps: "5", load: "80" });
  await startSession(page);
  const workoutUrl = page.url();
  await page.getByTestId("fitness-set-done").click();
  await finishWorkout(page);

  await page.goto(workoutUrl);
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "read");
  const linked = page.getByTestId("detail-linked");
  await expect(linked).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: '[data-testid="fitness-workout-editor"]' });
  await expectTouchFriendly(page, '[data-testid="fitness-workout-editor"]');
  await expect(linked.getByTestId("linked-row")).toHaveCount(0);
  await linked.getByTestId("detail-create-souvenir").click();
  const sheet = page.getByTestId("souvenir-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Jambes");
  await sheet.getByLabel(t("field.title"), { exact: true }).fill("Premier squat à 80 kg");
  await sheet.getByTestId("souvenir-submit").click();
  await expect(sheet).toHaveCount(0);
  await expect(linked.getByTestId("linked-row")).toHaveText([/Premier squat à 80 kg/]);

  // The souvenir links back to the workout.
  await linked.getByTestId("linked-row").click();
  await expect(page).toHaveURL(/\/souvenirs\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("souvenir-linked")).toContainText("Jambes");
});
