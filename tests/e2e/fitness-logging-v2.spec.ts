import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  addWorkoutExercise,
  createSession,
  finishWorkout,
  readLocalWorkouts,
  rowAction,
  setRowTarget,
  startFreeWorkout,
  startSession,
  t,
} from "./fitness-helpers";

/** 019 US3: log a set in one tap, from the target or the last séance. */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const squatBlock = (page: Page) => page.getByTestId("fitness-exercise-block-squat-barre");

async function squatSession(page: Page): Promise<string> {
  const id = await createSession(page, "Jambes");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await setRowTarget(page, 0, { sets: 3, reps: "5", load: "80", rest: "1 min 30" });
  return id;
}

test("✓ saves the target, and the next séance shows « Précédent »", async ({ page }) => {
  await signIn(page);
  const id = await squatSession(page);
  await startSession(page);
  const squat = squatBlock(page);
  await expect(squat.getByTestId("fitness-set-charge").first()).toHaveAttribute(
    "placeholder",
    "80",
  );
  await expect(squat.getByTestId("fitness-set-reps").first()).toHaveAttribute("placeholder", "5");
  // The rest is text only.
  await expect(squat.getByTestId("fitness-exercise-rest")).toHaveText("Repos 1 min 30");
  await expect(page.getByRole("timer")).toHaveCount(0);

  for (let n = 0; n < 3; n += 1) await squat.getByTestId("fitness-set-done").nth(n).click();
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises[0]?.sets)
    .toEqual([
      { reps: 5, chargeKg: 80, done: true },
      { reps: 5, chargeKg: 80, done: true },
      { reps: 5, chargeKg: 80, done: true },
    ]);
  // Every set field is at least 16 px, so a phone never zooms in.
  const sizes = await squat
    .locator("input")
    .evaluateAll((inputs) => inputs.map((input) => parseFloat(getComputedStyle(input).fontSize)));
  expect(sizes.length).toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  await finishWorkout(page);

  await page.goto(`/fitness/sessions/${id}`);
  await startSession(page);
  await expect(squatBlock(page).getByTestId("fitness-set-previous").first()).toHaveText("80 × 5");
});

test("− / + move by 2,5 kg and « 62,5 » is stored as 62.5", async ({ page }) => {
  await signIn(page);
  await squatSession(page);
  await startSession(page);
  const squat = squatBlock(page);
  const charge = squat.getByTestId("fitness-set-charge").first();
  await charge.focus();
  await squat.getByTestId("fitness-set-charge-up").click();
  await expect(charge).toHaveValue("82,5");
  await squat.getByTestId("fitness-set-charge-down").click();
  await squat.getByTestId("fitness-set-charge-down").click();
  await expect(charge).toHaveValue("77,5");

  const second = squat.getByTestId("fitness-set-charge").nth(1);
  await second.fill("62,5");
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises[0]?.sets[1])
    .toMatchObject({ chargeKg: 62.5, reps: 5, done: true });
});

test("a warm-up set shows « É », and + Série starts from the previous set", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  await page.getByTestId("fitness-workout-add-exercise").click();
  await page.getByTestId("fitness-exercise-search").fill("squat");
  await page
    .getByTestId("fitness-exercise-picker")
    .getByRole("button", { name: /^Squat à la barre$/i })
    .first()
    .click();
  const squat = squatBlock(page);
  await squat.getByTestId("fitness-set-charge").fill("40");
  await squat.getByTestId("fitness-set-reps").fill("10");
  await rowAction(page, squat.getByTestId("fitness-set-menu").first(), "fitness-set-action-warmup");
  await expect(squat.getByTestId("fitness-set-menu").first()).toHaveText(
    t("fitness.workout.warmupMark"),
  );

  // The first work set is numbered 1 and does not start from the warm-up's values.
  await squat.getByTestId("fitness-add-set").click();
  const first = squat.getByTestId("fitness-set-row").nth(1);
  await expect(first.getByTestId("fitness-set-menu")).toHaveText("1");
  await expect(first.getByTestId("fitness-set-charge")).not.toHaveAttribute("placeholder", "40");
  await first.getByTestId("fitness-set-charge").fill("60");
  await first.getByTestId("fitness-set-reps").fill("8");

  // + Série starts from the set before it: one ✓ logs it again.
  await squat.getByTestId("fitness-add-set").click();
  const second = squat.getByTestId("fitness-set-row").nth(2);
  await expect(second.getByTestId("fitness-set-menu")).toHaveText("2");
  await expect(second.getByTestId("fitness-set-charge")).toHaveAttribute("placeholder", "60");
  await expect(second.getByTestId("fitness-set-reps")).toHaveAttribute("placeholder", "8");
  await second.getByTestId("fitness-set-done").click();
  await expect
    .poll(async () => (await readLocalWorkouts(page))[0]?.loggedExercises[0]?.sets)
    .toEqual([
      { reps: 10, chargeKg: 40, done: true, warmup: true },
      { reps: 8, chargeKg: 60, done: true },
      { reps: 8, chargeKg: 60, done: true },
    ]);
});

test("the home offers to resume, and a second start asks first, without red", async ({ page }) => {
  await signIn(page);
  await startFreeWorkout(page);
  const inProgress = page.url();
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-resume-card")).toBeVisible();
  await page.getByTestId("fitness-free-workout").click();
  const busy = page.getByTestId("fitness-busy-sheet");
  await expect(busy).toBeVisible();
  for (const button of await busy.getByRole("button").all()) {
    await expect(button).not.toHaveClass(/erreur/);
  }
  await busy.getByTestId("fitness-busy-resume").click();
  await expect(page).toHaveURL(inProgress);
  await page.goto("/fitness");
  await page.getByTestId("fitness-resume").click();
  await expect(page).toHaveURL(inProgress);
});

async function fourByThree(page: Page): Promise<void> {
  await createSession(page, "Complet");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await addSessionExercise(page, "développé couché", /^Développé couché à la barre$/i);
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await addSessionExercise(page, "planche", /^Planche$/i);
  await setRowTarget(page, 0, { sets: 3, reps: "5", load: "80" });
  await setRowTarget(page, 1, { sets: 3, reps: "8", load: "60" });
  await setRowTarget(page, 2, { sets: 3, reps: "15" });
  await setRowTarget(page, 3, { sets: 3, duration: "45" });
}

/** Taps every ✓ of the workout, counting them. */
async function tapAllDone(page: Page, tap: (target: Locator) => Promise<void>): Promise<void> {
  const buttons = page.getByTestId("fitness-set-done");
  const count = await buttons.count();
  for (let n = 0; n < count; n += 1) await tap(buttons.nth(n));
}

test("a 4 × 3 séance done as planned takes 14 taps", async ({ page }) => {
  await signIn(page);
  await fourByThree(page);
  let taps = 0;
  const tap = async (target: Locator) => {
    taps += 1;
    await target.click();
  };
  await tap(page.getByTestId("fitness-session-start"));
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  await expect(page.getByTestId("fitness-set-done")).toHaveCount(12);
  await tapAllDone(page, tap);
  await tap(page.getByTestId("fitness-workout-complete"));
  await expect(page.getByTestId("fitness-finish-summary")).toBeVisible();
  expect(taps).toBeLessThanOrEqual(14);
  const [workout] = await readLocalWorkouts(page);
  expect(workout?.status).toBe("completed");
  expect(workout?.loggedExercises.flatMap((e) => e.sets).every((s) => s.done === true)).toBe(true);
  expect(workout?.loggedExercises[3]?.sets[0]).toEqual({ durationSeconds: 45, done: true });
});

test("the picker and the workout read the catalog from the device, never the network (A15)", async ({
  page,
  context,
}) => {
  await signIn(page);
  // The first visit to Sport seeds the device's catalog from the bundled document.
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-home")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open("muni");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const count = open.result
                .transaction("fitnessExerciseCatalog")
                .objectStore("fitnessExerciseCatalog")
                .count();
              count.onsuccess = () => {
                open.result.close();
                resolve(count.result);
              };
            };
          }),
      ),
    )
    .toBeGreaterThan(100);

  const catalogRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/fitness\/[\w-]+\.catalog\.json/.test(request.url())) catalogRequests.push(request.url());
  });
  await squatSession(page);
  await startSession(page);
  await expect(squatBlock(page)).toBeVisible();
  // Offline, the workout's picker still lists and adds exercises.
  await context.setOffline(true);
  try {
    await addWorkoutExercise(page, "pompes", /^Pompes$/i);
    await expect(page.getByTestId("fitness-exercise-block-pompes")).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  expect(catalogRequests).toEqual([]);
});

test("a whole séance logged offline reaches a second device", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  await squatSession(page);
  await startSession(page);
  await context.setOffline(true);
  await tapAllDone(page, (target) => target.click());
  await finishWorkout(page);
  await context.setOffline(false);

  const other = await browser.newContext({ storageState: await context.storageState() });
  const second = await other.newPage();
  await expect
    .poll(
      async () => {
        await second.goto("/fitness/history");
        await expect(second.getByTestId("fitness-history")).toBeVisible();
        return second.getByTestId("fitness-history-row").filter({ hasText: "Jambes" }).count();
      },
      { timeout: 20_000, intervals: [1_000] },
    )
    .toBe(1);
  await other.close();
});
