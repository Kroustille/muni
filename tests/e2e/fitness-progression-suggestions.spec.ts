import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  addWorkoutExercise,
  createSession,
  finishWorkout,
  readLocalTemplates,
  setRowTarget,
  startFreeWorkout,
  startSession,
  t,
} from "./fitness-helpers";

/** 019 US4: gentle, rule-based suggestions, applied or put off in one tap. */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const benchBlock = (page: Page) =>
  page.getByTestId("fitness-exercise-block-developpe-couche-barre");
const nextTime = (page: Page) => page.getByTestId("fitness-finish-suggestions");

async function benchSession(page: Page): Promise<string> {
  const id = await createSession(page, "Pecs");
  await addSessionExercise(page, "développé couché", /^Développé couché à la barre$/i);
  await setRowTarget(page, 0, { sets: 3, range: ["8", "12"], load: "60" });
  return id;
}

/** Every set at the top of the range: typing the reps fills the weight from the target. */
async function benchAtTop(page: Page, id: string): Promise<void> {
  await page.goto(`/fitness/sessions/${id}`);
  await startSession(page);
  const reps = benchBlock(page).getByTestId("fitness-set-reps");
  for (let n = 0; n < 3; n += 1) await reps.nth(n).fill("12");
  await expect(benchBlock(page).getByTestId("fitness-set-done").nth(2)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await finishWorkout(page);
}

test("a range done at the top proposes +2,5 kg; Appliquer updates the next séance", async ({
  page,
}) => {
  await signIn(page);
  const id = await benchSession(page);
  await benchAtTop(page, id);
  const card = nextTime(page).locator("li");
  await expect(nextTime(page)).toContainText(t("fitness.summary.next"));
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Essaie 62,5 kg pour 3 × 8.");
  // Calm: nothing on the summary is drawn in the error colour.
  await expect(page.getByTestId("fitness-finish-summary").locator('[class*="erreur"]')).toHaveCount(
    0,
  );

  await card.getByTestId("fitness-suggestion-apply").click();
  await expect(page.getByText(t("fitness.suggest.applied"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("action.cancel") })).toBeVisible();
  await expect(card).toHaveCount(0);

  await page.goto(`/fitness/sessions/${id}`);
  await expect(page.getByTestId("fitness-session-exercise-summary")).toHaveText(
    /^3 × 8–12 · 62,5 kg/,
  );
  await expect(page.getByTestId("fitness-session-suggestion")).toHaveCount(0);
  await startSession(page);
  const firstSet = benchBlock(page).getByTestId("fitness-set-row").first();
  await expect(firstSet.getByTestId("fitness-set-charge")).toHaveAttribute("placeholder", "62,5");
  await expect(firstSet.getByTestId("fitness-set-reps")).toHaveAttribute("placeholder", "8");
});

test("Appliquer works offline, and the séance holds the new target", async ({ page, context }) => {
  await signIn(page);
  const id = await benchSession(page);
  await benchAtTop(page, id);
  await context.setOffline(true);
  try {
    await nextTime(page).locator("li").getByTestId("fitness-suggestion-apply").click();
    await expect(page.getByText(t("fitness.suggest.applied"))).toBeVisible();
    await expect
      .poll(async () => {
        const stored = (await readLocalTemplates(page)).find((entry) => entry.id === id);
        return stored?.templateExercises[0]?.targetLoadKg;
      })
      .toBe(62.5);
  } finally {
    await context.setOffline(false);
  }
  await page.goto(`/fitness/sessions/${id}`);
  await expect(page.getByTestId("fitness-session-exercise-summary")).toHaveText(
    /^3 × 8–12 · 62,5 kg/,
  );
});

test("Plus tard hides a suggestion until the next success", async ({ page }) => {
  await signIn(page);
  const id = await benchSession(page);
  await benchAtTop(page, id);
  await nextTime(page).getByTestId("fitness-suggestion-later").click();
  await expect(nextTime(page).locator("li")).toHaveCount(0);

  await page.goto(`/fitness/sessions/${id}`);
  await expect(page.getByTestId("fitness-session-exercise-summary")).toHaveText(
    /^3 × 8–12 · 60 kg/,
  );
  await expect(page.getByTestId("fitness-session-suggestion")).toHaveCount(0);

  // Another success brings it back, on the séance page too.
  await benchAtTop(page, id);
  await expect(nextTime(page).locator("li")).toHaveCount(1);
  await page.goto(`/fitness/sessions/${id}`);
  await page.getByTestId("fitness-session-suggestion").click();
  const sheet = page.getByTestId("fitness-suggestion-sheet");
  await expect(sheet).toContainText("Essaie 62,5 kg pour 3 × 8.");
  await sheet.getByTestId("fitness-suggestion-apply").click();
  await expect(page.getByTestId("fitness-session-exercise-summary")).toHaveText(
    /^3 × 8–12 · 62,5 kg/,
  );
});

test("bodyweight 3 × 15 done twice proposes 3 × 17", async ({ page }) => {
  await signIn(page);
  const id = await createSession(page, "Pompes");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await setRowTarget(page, 0, { sets: 3, reps: "15" });
  for (let run = 1; run <= 2; run += 1) {
    await page.goto(`/fitness/sessions/${id}`);
    await startSession(page);
    const done = page.getByTestId("fitness-exercise-block-pompes").getByTestId("fitness-set-done");
    for (let n = 0; n < 3; n += 1) await done.nth(n).click();
    await finishWorkout(page);
    if (run === 1) await expect(nextTime(page)).toHaveCount(0);
  }
  await expect(nextTime(page).locator("li")).toContainText("Essaie 3 × 17.");
});

test("a free workout offers to keep what was done as a séance", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await addWorkoutExercise(page, "squat", /^Squat à la barre$/i);
  const squat = page.getByTestId("fitness-exercise-block-squat-barre");
  await squat.getByTestId("fitness-set-charge").fill("70");
  await squat.getByTestId("fitness-set-reps").fill("6");
  await finishWorkout(page);
  const card = page.getByTestId("fitness-suggestion-free");
  await expect(card).toContainText("Garder 1 × 6 · 70 kg squat à la barre comme objectif ?");
  await card.getByTestId("fitness-suggestion-apply").click();
  await expect(card).toHaveCount(0);
  await expect
    .poll(async () => (await readLocalTemplates(page)).map((row) => row.templateExercises[0]))
    .toEqual([
      expect.objectContaining({
        exerciseId: "squat-barre",
        defaultSetCount: 1,
        targetReps: 6,
        targetLoadKg: 70,
      }),
    ]);
});

test("with the suggestions switch off, nothing is proposed", async ({ page }) => {
  await signIn(page);
  await page.goto("/fitness/settings");
  const toggle = page.getByTestId("fitness-suggestions-toggle");
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("fitness-settings-saved")).toHaveText(t("fitness.settings.saved"));

  const id = await benchSession(page);
  await benchAtTop(page, id);
  await expect(nextTime(page)).toHaveCount(0);
  await page.goto(`/fitness/sessions/${id}`);
  await expect(page.getByTestId("fitness-session-exercise-summary")).toBeVisible();
  await expect(page.getByTestId("fitness-session-suggestion")).toHaveCount(0);
});

test("every Sport screen passes the accessibility checks", async ({ page }) => {
  test.slow();
  await signIn(page);
  const id = await benchSession(page);
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId("fitness-session-exercise-open").first().click();
  await expectNoSeriousA11yViolations(page, { include: '[data-testid="fitness-target-sheet"]' });
  await page.getByTestId("fitness-target-done").click();

  await startSession(page);
  const reps = benchBlock(page).getByTestId("fitness-set-reps");
  for (let n = 0; n < 3; n += 1) await reps.nth(n).fill("12");
  await expectNoSeriousA11yViolations(page);
  await finishWorkout(page);
  await expect(nextTime(page).locator("li")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-home")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.goto(`/fitness/sessions/${id}`);
  await page.getByTestId("fitness-session-suggestion").click();
  await expectNoSeriousA11yViolations(page, {
    include: '[data-testid="fitness-suggestion-sheet"]',
  });
  for (const route of ["/fitness/sessions", "/fitness/history", "/fitness/settings"]) {
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }
});
