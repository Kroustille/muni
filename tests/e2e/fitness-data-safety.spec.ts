import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { leaveField, typeInField } from "./direct-edit-helpers";
import { signIn } from "./list-helpers";
import {
  addWorkoutExercise,
  createSession,
  finishWorkout,
  readLocalTemplates,
  readLocalWorkouts,
  rowAction,
  startFreeWorkout,
  t,
  tPlural,
  weekDayCells,
} from "./fitness-helpers";

/**
 * Fitness data that used to be lost: a poison value in a set, a blank séance title, settings
 * switched back on another device, and a logged workout that could not be deleted.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const SYNC_WITHIN_MS = 20_000;

const doneDays = (page: Page) => weekDayCells(page, "done");

/** Retries `check` (each try reloads through `retry`) until it passes or the sync delay ends. */
async function eventually(check: () => Promise<void>, retry: () => Promise<void>): Promise<void> {
  const deadline = Date.now() + SYNC_WITHIN_MS;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      await check();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await retry();
    }
  }
  throw lastError ?? new Error(`not synced within ${SYNC_WITHIN_MS} ms`);
}

async function openSecondDevice(
  browser: Browser,
  signedIn: Page,
): Promise<{ context: BrowserContext; page: Page }> {
  const storageState = await signedIn.context().storageState();
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  return { context, page };
}

async function completeFreeWorkout(page: Page): Promise<void> {
  await startFreeWorkout(page);
  await addWorkoutExercise(page, "squat", /^Squat à la barre$/i);
  const block = page.getByTestId("fitness-exercise-block-squat-barre");
  await block.getByTestId("fitness-set-reps").fill("5");
  await block.getByTestId("fitness-set-charge").fill("80");
  await expect
    .poll(async () =>
      (await readLocalWorkouts(page)).some((w) =>
        w.loggedExercises.some((ex) => ex.sets[0]?.chargeKg === 80),
      ),
    )
    .toBe(true);
  await finishWorkout(page);
}

test("A1: an out-of-range value is not saved and every other set survives a reload", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await startFreeWorkout(page);

  await addWorkoutExercise(page, "deadlift", /Soulevé de terre/i);
  const deadlift = page.getByTestId("fitness-exercise-block-souleve-de-terre");
  await deadlift.getByTestId("fitness-set-reps").fill("8");
  await deadlift.getByTestId("fitness-set-charge").fill("100");
  // The poison value: RPE goes from 1 to 10. It lives behind « Plus ».
  await deadlift.getByTestId("fitness-exercise-more").click();
  await deadlift.getByTestId("fitness-set-rpe").fill("11");
  await expect.soft(deadlift.getByTestId("fitness-set-hint")).toHaveText(/1 à 10/);
  await expect
    .soft(deadlift.getByTestId("fitness-set-rpe"))
    .toHaveAttribute("aria-invalid", "true");

  // Every later change still saves: a second set, another exercise.
  await deadlift.getByTestId("fitness-add-set").click();
  await deadlift.getByTestId("fitness-set-reps").nth(1).fill("6");
  await deadlift.getByTestId("fitness-set-charge").nth(1).fill("110");
  await deadlift.getByTestId("fitness-set-rpe").nth(1).fill("8");
  await addWorkoutExercise(page, "pompes", /^Pompes$/i);
  const pompes = page.getByTestId("fitness-exercise-block-pompes");
  await pompes.getByTestId("fitness-set-reps").fill("12");

  const storedSets = async () => {
    const [workout] = await readLocalWorkouts(page);
    return workout?.loggedExercises.map((ex) => ex.sets);
  };
  await expect.poll(storedSets).toEqual([
    [
      { reps: 8, chargeKg: 100, done: true },
      { reps: 6, chargeKg: 110, rpe: 8, done: true },
    ],
    [{ reps: 12, done: true }],
  ]);

  await page.reload();
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();
  const reloaded = page.getByTestId("fitness-exercise-block-souleve-de-terre");
  await reloaded.getByTestId("fitness-exercise-more").click();
  await expect(reloaded.getByTestId("fitness-set-reps")).toHaveCount(2);
  await expect(reloaded.getByTestId("fitness-set-reps").nth(0)).toHaveValue("8");
  await expect(reloaded.getByTestId("fitness-set-charge").nth(0)).toHaveValue("100");
  await expect(reloaded.getByTestId("fitness-set-rpe").nth(0)).toHaveValue("");
  await expect(reloaded.getByTestId("fitness-set-reps").nth(1)).toHaveValue("6");
  await expect(reloaded.getByTestId("fitness-set-charge").nth(1)).toHaveValue("110");
  await expect(reloaded.getByTestId("fitness-set-rpe").nth(1)).toHaveValue("8");
  await expect(pompes.getByTestId("fitness-set-reps")).toHaveValue("12");

  // The keypads: whole numbers for reps, decimals (with a comma) for the charge.
  const reps = reloaded.getByTestId("fitness-set-reps").nth(1);
  const charge = reloaded.getByTestId("fitness-set-charge").nth(1);
  await expect(reps).toHaveAttribute("inputmode", "numeric");
  await expect(charge).toHaveAttribute("inputmode", "decimal");
  await reps.fill("8,5");
  await expect(reloaded.getByTestId("fitness-set-hint")).toHaveText(/entier/);
  await reps.fill("7");
  await expect(reloaded.getByTestId("fitness-set-hint")).toHaveCount(0);
  await charge.fill("112,5");
  await expect.poll(storedSets).toEqual([
    [
      { reps: 8, chargeKg: 100, done: true },
      { reps: 7, chargeKg: 112.5, rpe: 8, done: true },
    ],
    [{ reps: 12, done: true }],
  ]);
  await page.reload();
  await expect(page.getByTestId("fitness-set-charge").nth(1)).toHaveValue("112,5");
  expect(pageErrors).toEqual([]);
});

test("A16: tapping the chosen recovery energy again clears it", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await startFreeWorkout(page);
  await finishWorkout(page);

  const storedRecovery = async () => {
    const [workout] = await readLocalWorkouts(page);
    return (workout as unknown as { recovery: unknown } | undefined)?.recovery;
  };
  await page.getByTestId("fitness-recovery-energy-4").click();
  await expect.poll(storedRecovery).toEqual({ energy: 4 });
  await page.getByTestId("fitness-recovery-energy-3").click();
  await expect.poll(storedRecovery).toEqual({ energy: 3 });
  await expect(page.getByTestId("fitness-recovery-energy-3")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByTestId("fitness-recovery-energy-3").click();
  await expect.poll(storedRecovery).toBeNull();
  expect(pageErrors).toEqual([]);
});

test("A2: a blank séance title shows a hint and is never saved or duplicated", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await createSession(page, "Haut du corps");
  await typeInField(page, "title", "   ");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
  await expect(page.getByTestId("fitness-session-title")).toHaveText("Haut du corps");
  expect((await readLocalTemplates(page)).map((row) => row.title)).toEqual(["Haut du corps"]);

  await typeInField(page, "title", "Bas du corps");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveCount(0);
  await expect
    .poll(async () => (await readLocalTemplates(page)).map((row) => row.title))
    .toEqual(["Bas du corps"]);
  expect(pageErrors).toEqual([]);
});

test("A2: leaving the séance page mid-edit keeps the title typed there", async ({ page }) => {
  await signIn(page);
  await createSession(page, "Mobilité");
  await typeInField(page, "title", "Mobilité douce");
  // Back with the title still open: leaving saves it.
  await page.goBack();
  await expect
    .poll(async () => (await readLocalTemplates(page)).map((row) => row.title))
    .toEqual(["Mobilité douce"]);
  await page.goto("/fitness/sessions");
  await expect(
    page.getByTestId("fitness-session-row").filter({ hasText: "Mobilité douce" }),
  ).toBeVisible();
});

test("A3: a setting switched back on one device reaches the other", async ({ browser }) => {
  const pageA = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(pageA);
  const { page: pageB, context: contextB } = await openSecondDevice(browser, pageA);

  const toggles = (page: Page) => ({
    adherence: page.getByTestId("fitness-adherence-toggle"),
    suggestions: page.getByTestId("fitness-suggestions-toggle"),
  });
  const save = async (page: Page, adherence: boolean, suggestions: boolean) => {
    await page.goto("/fitness/settings");
    const wanted = { adherence, suggestions };
    for (const [name, toggle] of Object.entries(toggles(page))) {
      await expect(toggle).toBeEnabled();
      const on = (await toggle.getAttribute("aria-checked")) === "true";
      if (on === wanted[name as keyof typeof wanted]) continue;
      const pushed = page.waitForResponse(
        (response) => response.url().includes("/api/sync/fitness/push") && response.ok(),
      );
      await toggle.click();
      await pushed;
    }
  };
  const expectOnB = async (adherence: boolean, suggestions: boolean) => {
    await pageB.goto("/fitness/settings");
    await eventually(
      async () => {
        const { adherence: a, suggestions: s } = toggles(pageB);
        await expect(a).toHaveAttribute("aria-checked", String(adherence), { timeout: 1_000 });
        await expect(s).toHaveAttribute("aria-checked", String(suggestions), { timeout: 1 });
      },
      () => pageB.reload().then(() => undefined),
    );
  };

  await save(pageA, true, false);
  await expectOnB(true, false);

  // Switching back: « off » used to lose to « on » in the server merge.
  await save(pageA, false, true);
  await expectOnB(false, true);
  await pageA.goto("/fitness/settings");
  await expect(toggles(pageA).adherence).toHaveAttribute("aria-checked", "false");
  await expect(toggles(pageA).suggestions).toHaveAttribute("aria-checked", "true");

  await contextB.close();
  await pageA.context().close();
});

test("A4: deletes a logged workout from the history, with undo, on both devices", async ({
  browser,
}) => {
  const pageA = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(pageA);
  await completeFreeWorkout(pageA);
  const { page: pageB, context: contextB } = await openSecondDevice(browser, pageA);
  const rowsOn = (page: Page) => page.getByTestId("fitness-history-row");

  await pageB.goto("/fitness/history");
  await eventually(
    () => expect(rowsOn(pageB)).toHaveCount(1, { timeout: 1_000 }),
    () => pageB.reload().then(() => undefined),
  );

  // Delete, then undo from the toast: the workout comes back on both devices.
  await pageA.goto("/fitness/history");
  await expect(rowsOn(pageA)).toHaveCount(1);
  await rowAction(
    pageA,
    rowsOn(pageA).first().getByTestId("fitness-history-row-menu"),
    "fitness-history-action-delete",
  );
  await expect(rowsOn(pageA)).toHaveCount(0);
  await expect(pageA.getByText(t("fitness.history.deleted"))).toBeVisible();
  const restorePushed = pageA.waitForResponse(
    (response) => response.url().includes("/api/sync/fitness/push") && response.ok(),
  );
  await pageA.getByRole("button", { name: t("action.undo") }).click();
  await expect(rowsOn(pageA)).toHaveCount(1);
  await restorePushed;
  await pageA.reload();
  await expect(rowsOn(pageA)).toHaveCount(1);
  await pageB.reload();
  await eventually(
    () => expect(rowsOn(pageB)).toHaveCount(1, { timeout: 1_000 }),
    () => pageB.reload().then(() => undefined),
  );

  // Delete for good: gone from the history, home, progression, Aujourd'hui and the fil de vie.
  const threadWorkouts = pageA
    .getByTestId("timeline-entry")
    .locator('a[href^="/fitness/workout/"]');
  await pageA.goto("/fitness");
  await expect(doneDays(pageA)).toHaveCount(1);
  await expect(pageA.getByTestId("fitness-week-count")).toHaveText(
    tPlural("fitness.home.weekCount", 1),
  );
  await pageA.goto("/");
  await expect(pageA.getByTestId("today-week")).toContainText("1 séance");
  await pageA.goto("/fitness/exercises/squat-barre/progression");
  await expect(pageA.getByTestId("fitness-progression-session")).toHaveCount(1);
  await pageA.goto("/souvenirs");
  await expect(threadWorkouts).toHaveCount(1);
  await pageA.goto("/fitness/history");
  const deletePushed = pageA.waitForResponse(
    (response) => response.url().includes("/api/sync/fitness/push") && response.ok(),
  );
  await rowAction(
    pageA,
    rowsOn(pageA).first().getByTestId("fitness-history-row-menu"),
    "fitness-history-action-delete",
  );
  await expect(rowsOn(pageA)).toHaveCount(0);
  await deletePushed;
  const [stored] = await readLocalWorkouts(pageA);
  expect(stored?.deletedAt).not.toBeNull();

  await pageA.reload();
  await expect(pageA.getByTestId("fitness-history")).toBeVisible();
  await expect(rowsOn(pageA)).toHaveCount(0);
  await pageA.goto("/fitness");
  await expect(pageA.getByTestId("fitness-week-strip")).toBeVisible();
  await expect(doneDays(pageA)).toHaveCount(0);
  await expect(pageA.getByTestId("fitness-week-count")).toHaveCount(0);
  await expect(pageA.getByRole("link", { name: /Séance libre/ })).toHaveCount(0);
  await pageA.goto("/fitness/exercises/squat-barre/progression");
  // Loaded once the heading carries the exercise name.
  await expect(pageA.getByRole("heading", { level: 1 })).toHaveText(/\S/);
  await expect(pageA.getByTestId("fitness-progression-session")).toHaveCount(0);
  await pageA.goto("/");
  await expect(pageA.getByTestId("today-greeting")).toBeVisible();
  await expect(pageA.getByTestId("today-week")).toHaveCount(0);
  await pageA.goto("/souvenirs");
  await expect(pageA.getByTestId("timeline-period-prev")).toBeVisible();
  await expect(threadWorkouts).toHaveCount(0);

  await pageB.goto("/fitness/history");
  await eventually(
    () => expect(rowsOn(pageB)).toHaveCount(0, { timeout: 1_000 }),
    () => pageB.reload().then(() => undefined),
  );

  await contextB.close();
  await pageA.context().close();
});
