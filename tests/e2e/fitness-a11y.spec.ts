import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  expectTouchFriendly,
  finishWorkout,
  planSession,
  setRowTarget,
  startFreeWorkout,
  startSession,
} from "./fitness-helpers";

/**
 * 019 SC-008, FR-090: the Sport screens, sheets and the Aujourd'hui tile pass axe with no serious
 * or critical violation in light and dark, every control is at least 44 px, every field 16 px.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** axe in both themes, then the touch sizes, on one screen or sheet. */
async function check(page: Page, scope: string): Promise<void> {
  await expect(page.locator(scope).first()).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: scope });
  await expectTouchFriendly(page, scope);
}

const BENCH = "developpe-couche-barre";

test("every Sport screen passes axe in both themes, with 44 px targets and 16 px fields", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);

  // The séance page with a target, a plan and « Prochaines dates »; its sheets.
  await createSession(page, "Haut du corps");
  await addSessionExercise(page, "développé couché", /^Développé couché à la barre$/i);
  await setRowTarget(page, 0, { sets: 3, range: ["8", "12"], load: "60", rest: "2 min" });
  await planSession(page, "tomorrow");
  await check(page, '[data-testid="fitness-session-page"]');
  await page.getByTestId("fitness-session-menu").click();
  await check(page, '[data-testid="fitness-session-actions"]');
  await page.getByTestId("fitness-session-action-plan").click();
  await check(page, '[data-testid="fitness-plan-sheet"]');
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("fitness-plan-sheet")).toHaveCount(0);
  await page.getByTestId("fitness-session-exercise-open").first().click();
  await check(page, '[data-testid="fitness-target-sheet"]');
  await page.getByTestId("fitness-target-done").click();
  await expect(page.getByTestId("fitness-target-sheet")).toHaveCount(0);

  // The workout, with its set fields, then the finish summary.
  await startSession(page);
  const reps = page.getByTestId(`fitness-exercise-block-${BENCH}`).getByTestId("fitness-set-reps");
  for (let n = 0; n < 3; n += 1) await reps.nth(n).fill("12");
  await check(page, '[data-testid="fitness-workout-editor"]');
  await finishWorkout(page);
  await check(page, '[data-testid="fitness-finish-summary"]');

  // The home with « Prévu », the week strip and « Récent »; the lists and the progression.
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-planned-row")).toHaveCount(1);
  await check(page, '[data-testid="fitness-home"]');
  for (const [route, scope] of [
    ["/fitness/sessions", "fitness-session-list-page"],
    ["/fitness/history", "fitness-history"],
    ["/fitness/exercises", "fitness-exercises"],
    [`/fitness/exercises/${BENCH}/progression`, "fitness-progression"],
    ["/fitness/settings", "fitness-settings"],
  ] as const) {
    await page.goto(route);
    await expect(page.locator("h1")).toHaveText(/\S/);
    await check(page, `[data-testid="${scope}"]`);
  }

  // A séance in progress: the resume card on the home, the tile on Aujourd'hui.
  await startFreeWorkout(page);
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-resume-card")).toBeVisible();
  await check(page, '[data-testid="fitness-home"]');
  await page.goto("/");
  await expect(page.getByTestId("today-in-progress-workout")).toBeVisible();
  await check(page, '[data-testid="today-in-progress"]');

  // Offline, the home reads the same from the device and still passes.
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-week-strip")).toBeVisible();
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByTestId("fitness-resume-card")).toBeVisible();
    await check(page, '[data-testid="fitness-home"]');
  } finally {
    await context.setOffline(false);
  }
});
