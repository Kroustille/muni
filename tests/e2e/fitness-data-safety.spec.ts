import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";
import { seedFitnessSessionLibrary } from "./fitness-helpers";

/**
 * Fitness data that used to be lost: a poison value in a set, a blank séance title, settings
 * switched back on another device, and a logged workout that could not be deleted.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const t = (key: keyof typeof fr): string => fr[key];

const SYNC_WITHIN_MS = 20_000;

type StoredSet = { reps?: number; chargeKg?: number; rpe?: number };
type StoredWorkout = {
  id: string;
  title: string;
  deletedAt: string | null;
  loggedExercises: { exerciseId: string; sets: StoredSet[] }[];
};

/** The workouts as IndexedDB holds them, deleted ones included. */
function readLocalWorkouts(page: Page): Promise<StoredWorkout[]> {
  return page.evaluate(
    () =>
      new Promise<StoredWorkout[]>((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction("fitnessWorkoutLogs")
            .objectStore("fitnessWorkoutLogs")
            .getAll();
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result as StoredWorkout[]);
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
}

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

async function pickExercise(page: Page, search: string, name: RegExp): Promise<void> {
  await page.getByRole("button", { name: /Ajouter un exercice/i }).click();
  await page.getByTestId("fitness-exercise-search").fill(search);
  await page.getByRole("button", { name }).first().click();
}

async function completeFreeWorkout(page: Page): Promise<void> {
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();
  await pickExercise(page, "squat", /^Squat à la barre$/i);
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
  await page.getByTestId("fitness-workout-complete").click();
  await expect(page.getByTestId("fitness-workout-finished")).toBeVisible();
}

test("A1: an out-of-range value is not saved and every other set survives a reload", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await seedFitnessSessionLibrary(page, "Poison");
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();

  await pickExercise(page, "deadlift", /Soulevé de terre/i);
  const deadlift = page.getByTestId("fitness-exercise-block-souleve-de-terre");
  await deadlift.getByTestId("fitness-set-reps").fill("8");
  await deadlift.getByTestId("fitness-set-charge").fill("100");
  // The poison value: RPE goes from 1 to 10.
  await deadlift.getByTestId("fitness-set-rpe").fill("11");
  await expect.soft(deadlift.getByTestId("fitness-set-hint")).toHaveText(/1 à 10/);
  await expect
    .soft(deadlift.getByTestId("fitness-set-rpe"))
    .toHaveAttribute("aria-invalid", "true");

  // Every later change still saves: a second set, another exercise.
  await deadlift.getByRole("button", { name: t("fitness.workout.addSet") }).click();
  await deadlift.getByTestId("fitness-set-reps").nth(1).fill("6");
  await deadlift.getByTestId("fitness-set-charge").nth(1).fill("110");
  await deadlift.getByTestId("fitness-set-rpe").nth(1).fill("8");
  await pickExercise(page, "pompes", /^Pompes$/i);
  const pompes = page.getByTestId("fitness-exercise-block-pompes");
  await pompes.getByTestId("fitness-set-reps").fill("12");

  const storedSets = async () => {
    const [workout] = await readLocalWorkouts(page);
    return workout?.loggedExercises.map((ex) => ex.sets);
  };
  await expect.poll(storedSets).toEqual([
    [
      { reps: 8, chargeKg: 100 },
      { reps: 6, chargeKg: 110, rpe: 8 },
    ],
    [{ reps: 12 }],
  ]);

  await page.reload();
  await expect(page.getByTestId("fitness-workout-editor")).toBeVisible();
  const reloaded = page.getByTestId("fitness-exercise-block-souleve-de-terre");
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
      { reps: 8, chargeKg: 100 },
      { reps: 7, chargeKg: 112.5, rpe: 8 },
    ],
    [{ reps: 12 }],
  ]);
  await page.reload();
  await expect(page.getByTestId("fitness-set-charge").nth(1)).toHaveValue("112,5");
  expect(pageErrors).toEqual([]);
});

test("A16: emptying the recovery energy clears it instead of failing", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await seedFitnessSessionLibrary(page, "Récup");
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await page.getByTestId("fitness-workout-complete").click();
  await expect(page.getByTestId("fitness-workout-finished")).toBeVisible();

  const energy = page.getByTestId("fitness-recovery-energy");
  const storedRecovery = async () => {
    const [workout] = await readLocalWorkouts(page);
    return (workout as unknown as { recovery: unknown } | undefined)?.recovery;
  };
  await energy.fill("4");
  await expect.poll(storedRecovery).toEqual({ energy: 4 });
  await energy.fill("6");
  await expect(page.getByTestId("fitness-recovery-hint")).toBeVisible();
  await expect.poll(storedRecovery).toEqual({ energy: 4 });
  await energy.fill("");
  await expect(page.getByTestId("fitness-recovery-hint")).toHaveCount(0);
  await expect.poll(storedRecovery).toBeNull();
  expect(pageErrors).toEqual([]);
});

test("A2: a blank séance title shows a hint, and saving again never duplicates", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await signIn(page);
  await page.goto("/fitness/sessions");
  await page.getByRole("button", { name: /Ajouter une séance/i }).click();
  await page.getByTestId("fitness-session-template-title").first().fill("Haut du corps");
  await page.getByRole("button", { name: /Ajouter une séance/i }).click();
  await page.getByTestId("fitness-session-template-title").nth(1).fill("   ");
  await page.getByTestId("fitness-session-library-save").click();

  await expect(page.getByTestId("fitness-session-template-title-hint")).toBeVisible();
  await expect(page.getByTestId("fitness-session-template-title").nth(1)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(/\/fitness\/sessions$/);

  await page.getByTestId("fitness-session-template-title").nth(1).fill("Bas du corps");
  await expect(page.getByTestId("fitness-session-template-title-hint")).toHaveCount(0);
  await page.getByTestId("fitness-session-library-save").click();
  await expect(page).toHaveURL(/\/fitness$/);

  await page.goto("/fitness/sessions");
  await expect
    .poll(() =>
      page
        .getByTestId("fitness-session-template-title")
        .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value)),
    )
    .toEqual(["Haut du corps", "Bas du corps"]);
  expect(pageErrors).toEqual([]);
});

test("A2: leaving the séance library keeps the séances edited there", async ({ page }) => {
  await signIn(page);
  await page.goto("/fitness");
  await page.getByRole("link", { name: t("fitness.home.createSessions") }).click();
  await expect(page).toHaveURL(/\/fitness\/sessions$/);
  await page.getByRole("button", { name: /Ajouter une séance/i }).click();
  await page.getByTestId("fitness-session-template-title").fill("Mobilité");
  // Back without « Enregistrer »: the séance is kept.
  await page.goBack();
  await expect(page).toHaveURL(/\/fitness$/);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string[]>((resolve, reject) => {
            const open = indexedDB.open("muni");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const request = open.result
                .transaction("fitnessSessionTemplates")
                .objectStore("fitnessSessionTemplates")
                .getAll();
              request.onsuccess = () => {
                open.result.close();
                resolve((request.result as { title: string }[]).map((row) => row.title));
              };
            };
          }),
      ),
    )
    .toEqual(["Mobilité"]);

  await page.goto("/fitness/sessions");
  await expect
    .poll(() =>
      page
        .getByTestId("fitness-session-template-title")
        .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value)),
    )
    .toEqual(["Mobilité"]);
});

test("A3: a setting switched back on one device reaches the other", async ({ browser }) => {
  const pageA = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(pageA);
  const { page: pageB, context: contextB } = await openSecondDevice(browser, pageA);

  const saveUnit = async (page: Page, unit: "kg" | "lb", adherence: boolean) => {
    await page.goto("/fitness/settings");
    await page.getByLabel(t("fitness.settings.chargeUnit")).selectOption(unit);
    await page.getByTestId("fitness-adherence-toggle").setChecked(adherence);
    const pushed = page.waitForResponse(
      (response) => response.url().includes("/api/sync/fitness/push") && response.ok(),
    );
    await page.getByTestId("fitness-settings-save").click();
    await pushed;
  };
  const expectOnB = async (unit: "kg" | "lb", adherence: boolean) => {
    await pageB.goto("/fitness/settings");
    await eventually(
      async () => {
        await expect(pageB.getByLabel(t("fitness.settings.chargeUnit"))).toHaveValue(unit, {
          timeout: 1_000,
        });
        if (adherence) {
          await expect(pageB.getByTestId("fitness-adherence-toggle")).toBeChecked({ timeout: 1 });
        } else {
          await expect(pageB.getByTestId("fitness-adherence-toggle")).not.toBeChecked({
            timeout: 1,
          });
        }
      },
      () => pageB.reload().then(() => undefined),
    );
  };

  await saveUnit(pageA, "lb", true);
  await expectOnB("lb", true);

  // Switching back: kg and « off » used to lose to lb and « on » in the server merge.
  await saveUnit(pageA, "kg", false);
  await expectOnB("kg", false);
  await pageA.goto("/fitness/settings");
  await expect(pageA.getByLabel(t("fitness.settings.chargeUnit"))).toHaveValue("kg");
  await expect(pageA.getByTestId("fitness-adherence-toggle")).not.toBeChecked();

  await contextB.close();
  await pageA.context().close();
});

test("A4: deletes a logged workout from the history, with undo, on both devices", async ({
  browser,
}) => {
  const pageA = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(pageA);
  await seedFitnessSessionLibrary(pageA, "Jambes");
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
  await rowsOn(pageA)
    .getByRole("button", { name: t("action.delete") })
    .click();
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

  // Delete for good: gone from the history, home, progression, Aujourd'hui and the récap.
  await pageA.goto("/fitness");
  await expect(pageA.getByTestId("fitness-week-strip")).toContainText("1 fait");
  await pageA.goto("/");
  await expect(pageA.getByTestId("today-week")).toContainText("1 séance");
  await pageA.goto("/fitness/exercises/squat-barre/progression");
  await expect(pageA.getByTestId("fitness-progression").locator("li")).toHaveCount(1);
  await pageA.goto("/recap");
  await expect(pageA.locator('a[href^="/fitness/workout/"]')).toHaveCount(1);
  await pageA.goto("/fitness/history");
  const deletePushed = pageA.waitForResponse(
    (response) => response.url().includes("/api/sync/fitness/push") && response.ok(),
  );
  await rowsOn(pageA)
    .getByRole("button", { name: t("action.delete") })
    .click();
  await expect(rowsOn(pageA)).toHaveCount(0);
  await deletePushed;
  const [stored] = await readLocalWorkouts(pageA);
  expect(stored?.deletedAt).not.toBeNull();

  await pageA.reload();
  await expect(pageA.getByTestId("fitness-history")).toBeVisible();
  await expect(rowsOn(pageA)).toHaveCount(0);
  await pageA.goto("/fitness");
  await expect(pageA.getByTestId("fitness-week-strip")).toContainText("0 fait");
  await expect(pageA.getByRole("link", { name: /Séance libre/ })).toHaveCount(0);
  await pageA.goto("/fitness/exercises/squat-barre/progression");
  await expect(pageA.getByTestId("fitness-progression").locator("li")).toHaveCount(0);
  await pageA.goto("/");
  await expect(pageA.getByTestId("today-greeting")).toBeVisible();
  await expect(pageA.getByTestId("today-week")).toHaveCount(0);
  await pageA.goto("/recap");
  await expect(pageA.getByTestId("recap-period-prev")).toBeVisible();
  await expect(pageA.locator('a[href^="/fitness/workout/"]')).toHaveCount(0);

  await pageB.goto("/fitness/history");
  await eventually(
    () => expect(rowsOn(pageB)).toHaveCount(0, { timeout: 1_000 }),
    () => pageB.reload().then(() => undefined),
  );

  await contextB.close();
  await pageA.context().close();
});
