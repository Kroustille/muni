import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";

/** 019 flows: « Nouvelle séance », the séance page, the Objectif sheet and the workout page. */

export const t = (key: keyof typeof fr): string => fr[key];
export { tPlural } from "../../src/i18n";

/** The Sport home's week strip cells (`fitness-week-day`), all of them or those in one state. */
export function weekDayCells(page: Page, state?: "done" | "planned" | "skipped" | "none") {
  const cells = page.getByTestId("fitness-week-strip").getByTestId("fitness-week-day");
  return state === undefined ? cells : cells.and(page.locator(`[data-state="${state}"]`));
}

/** « Nouvelle séance » from Tes séances; lands on the new séance page and returns its id. */
export async function createSession(page: Page, title: string): Promise<string> {
  await page.goto("/fitness/sessions");
  await page.getByTestId("fitness-new-session").click();
  await page.getByTestId("fitness-new-session-title").fill(title);
  await page.getByTestId("fitness-new-session-create").click();
  await expect(page).toHaveURL(/\/fitness\/sessions\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("fitness-session-title")).toHaveText(title);
  return page.url().split("/").at(-1)!;
}

/** Kept for the specs written before 019: one séance, no exercise, then back on the Sport home. */
export async function seedFitnessSessionLibrary(page: Page, title: string): Promise<void> {
  await createSession(page, title);
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-home")).toBeVisible();
}

/** Picks an exercise in the picker opened by `opener`. */
export async function pickExercise(
  page: Page,
  opener: Locator,
  search: string,
  name: RegExp,
): Promise<void> {
  await opener.click();
  await page.getByTestId("fitness-exercise-search").fill(search);
  await page.getByTestId("fitness-exercise-picker").getByRole("button", { name }).first().click();
  await expect(page.getByTestId("fitness-exercise-picker")).toHaveCount(0);
}

/** The exercise rows of the séance page (`fitness-session-exercise-<key>`). */
const sessionRows = (page: Page) => page.locator('li[data-testid^="fitness-session-exercise-"]');

/** Adds an exercise and waits for its row: the séance is saved before the test moves on. */
export async function addSessionExercise(page: Page, search: string, name: RegExp): Promise<void> {
  const before = await sessionRows(page).count();
  await pickExercise(page, page.getByTestId("fitness-session-add-exercise"), search, name);
  await expect(sessionRows(page)).toHaveCount(before + 1);
}

export async function addWorkoutExercise(page: Page, search: string, name: RegExp): Promise<void> {
  await pickExercise(page, page.getByTestId("fitness-workout-add-exercise"), search, name);
}

export type TargetInput = {
  sets?: number;
  reps?: string;
  range?: [string, string];
  duration?: string;
  load?: string;
  rest?: string;
};

/** Opens the Objectif sheet of a séance row, fills it and closes it with OK. */
export async function setRowTarget(page: Page, row: number, target: TargetInput): Promise<void> {
  await page.getByTestId("fitness-session-exercise-open").nth(row).click();
  const sheet = page.getByTestId("fitness-target-sheet");
  await expect(sheet).toBeVisible();
  if (target.sets !== undefined) {
    await sheet.getByTestId("fitness-target-sets").fill(String(target.sets));
  }
  if (target.reps !== undefined) {
    await sheet.getByTestId("fitness-target-fixed").click();
    await sheet.getByTestId("fitness-target-reps").fill(target.reps);
  }
  if (target.range !== undefined) {
    await sheet.getByTestId("fitness-target-range").click();
    await sheet.getByTestId("fitness-target-reps-min").fill(target.range[0]);
    await sheet.getByTestId("fitness-target-reps-max").fill(target.range[1]);
  }
  if (target.duration !== undefined) {
    await sheet.getByTestId("fitness-target-duration").fill(target.duration);
  }
  if (target.load !== undefined) {
    const add = sheet.getByTestId("fitness-target-add-weight");
    if ((await add.count()) > 0) await add.click();
    await sheet.getByTestId("fitness-target-load").fill(target.load);
  }
  if (target.rest !== undefined) {
    await sheet
      .getByTestId("fitness-target-rest")
      .getByRole("button", { name: target.rest })
      .click();
  }
  await sheet.getByTestId("fitness-target-done").click();
  await expect(sheet).toHaveCount(0);
  // The sheet closes before the row is written: wait for the device to hold the new target, so a
  // test that leaves the page right after (Commencer, goto) starts from the saved séance.
  const templateId = page.url().split("/").at(-1);
  const wanted: Record<string, number> = {};
  if (target.sets !== undefined) wanted.defaultSetCount = target.sets;
  if (target.reps !== undefined) wanted.targetReps = Number(target.reps);
  if (target.range !== undefined) wanted.targetRepsMax = Number(target.range[1]);
  if (target.load !== undefined) wanted.targetLoadKg = Number(target.load.replace(",", "."));
  await expect
    .poll(async () => {
      const stored = (await readLocalTemplates(page)).find((entry) => entry.id === templateId);
      const saved = stored?.templateExercises[row];
      return (
        saved !== undefined && Object.entries(wanted).every(([key, value]) => saved[key] === value)
      );
    })
    .toBe(true);
}

export type PlanChoice = "today" | "tomorrow" | { date: string };

const livePlans = async (page: Page) =>
  (await readLocalRows<{ deletedAt: string | null }>(page, "fitnessScheduledSessions")).filter(
    (row) => row.deletedAt === null,
  ).length;

/** « ⋯ › Planifier » on the séance page; waits for the device to hold the planned séance. */
export async function planSession(page: Page, choice: PlanChoice): Promise<void> {
  const before = await livePlans(page);
  await rowAction(page, page.getByTestId("fitness-session-menu"), "fitness-session-action-plan");
  const sheet = page.getByTestId("fitness-plan-sheet");
  await expect(sheet).toBeVisible();
  if (choice === "today") {
    await sheet.getByRole("button", { name: t("fitness.planned.today") }).click();
  } else if (choice === "tomorrow") {
    await sheet.getByRole("button", { name: t("fitness.planned.tomorrow") }).click();
  } else {
    await sheet.getByRole("button", { name: t("fitness.planned.pickDate") }).click();
    await sheet.getByTestId("fitness-plan-date").fill(choice.date);
  }
  await sheet.getByTestId("fitness-plan-confirm").click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => livePlans(page)).toBe(before + 1);
}

/** Commencer on the séance page; lands on the workout. */
export async function startSession(page: Page): Promise<void> {
  await page.getByTestId("fitness-session-start").click();
  await expect(page).toHaveURL(/\/fitness\/workout\//);
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
}

/** Séance libre from the Sport home. */
export async function startFreeWorkout(page: Page): Promise<void> {
  await page.goto("/fitness");
  await page.getByTestId("fitness-free-workout").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
}

/** Terminer la séance; the finish summary shows. */
export async function finishWorkout(page: Page): Promise<void> {
  await page.getByTestId("fitness-workout-complete").click();
  await expect(page.getByTestId("fitness-finish-summary")).toBeVisible();
}

/** Opens the « ⋯ » sheet of a row and picks one of its actions. */
export async function rowAction(page: Page, menu: Locator, action: string): Promise<void> {
  await menu.click();
  await page.getByTestId(action).click();
}

type Store = "fitnessWorkoutLogs" | "fitnessSessionTemplates" | "fitnessScheduledSessions";

/** Every row of a fitness store as IndexedDB holds it, deleted ones included. */
export function readLocalRows<T>(page: Page, store: Store): Promise<T[]> {
  return page.evaluate(
    (name) =>
      new Promise<T[]>((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result as T[]);
          };
          request.onerror = () => reject(request.error);
        };
      }),
    store,
  );
}

export type StoredSet = {
  reps?: number;
  chargeKg?: number;
  rpe?: number;
  durationSeconds?: number;
  done?: boolean;
  warmup?: boolean;
};
export type StoredWorkout = {
  id: string;
  title: string;
  status: string;
  deletedAt: string | null;
  loggedExercises: { exerciseId: string; sets: StoredSet[]; target?: Record<string, number> }[];
};
export type StoredTemplate = {
  id: string;
  title: string;
  deletedAt: string | null;
  templateExercises: Record<string, unknown>[];
};

export const readLocalWorkouts = (page: Page) =>
  readLocalRows<StoredWorkout>(page, "fitnessWorkoutLogs");
export const readLocalTemplates = (page: Page) =>
  readLocalRows<StoredTemplate>(page, "fitnessSessionTemplates");

export type SeedExercise = {
  exerciseId: string;
  nameFrSnapshot: string;
  sets: StoredSet[];
  target?: Record<string, number>;
  templateExerciseKey?: string;
};
export type SeedWorkout = { calendarDate: string; title?: string; exercises: SeedExercise[] };
export type SeedTemplate = { title: string; rows: Record<string, unknown>[] };

/**
 * Pushes finished workouts (and séances) straight to the server for the signed-in account, then
 * reloads so the device pulls them: a long history without tapping through dozens of workouts.
 */
export async function seedWorkoutHistory(
  page: Page,
  workouts: readonly SeedWorkout[],
  templates: readonly SeedTemplate[] = [],
): Promise<{ workoutIds: string[]; templateIds: string[] }> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000019`;
  const stamps = (fields: string[]) => Object.fromEntries(fields.map((field) => [field, stamp]));
  const workoutRows = workouts.map((workout) => ({
    id: randomUUID(),
    status: "completed",
    calendar_date: workout.calendarDate,
    session_template_id: null,
    scheduled_session_id: null,
    title: workout.title ?? "Haut du corps",
    started_at: `${workout.calendarDate}T17:00:00.000Z`,
    completed_at: `${workout.calendarDate}T17:45:00.000Z`,
    catalog_version: 1,
    logged_exercises: workout.exercises,
    recovery: null,
    deleted_at: null,
    fields_updated_at: stamps([
      "status",
      "calendar_date",
      "session_template_id",
      "scheduled_session_id",
      "title",
      "started_at",
      "completed_at",
      "catalog_version",
      "logged_exercises",
      "recovery",
      "deleted_at",
    ]),
  }));
  const templateRows = templates.map((template, index) => ({
    id: randomUUID(),
    title: template.title,
    sort_order: index,
    template_exercises: template.rows,
    deleted_at: null,
    fields_updated_at: stamps(["title", "sort_order", "template_exercises", "deleted_at"]),
  }));
  const origin = new URL(page.url()).origin;
  for (let start = 0; start < Math.max(workoutRows.length, 1); start += 100) {
    const response = await page.request.post("/api/sync/fitness/push", {
      headers: { origin },
      data: {
        sessionTemplates: start === 0 ? templateRows : [],
        workoutLogs: workoutRows.slice(start, start + 100),
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  await page.reload();
  await expect
    .poll(async () => (await readLocalWorkouts(page)).length, { timeout: 15_000 })
    .toBe(workoutRows.length);
  return {
    workoutIds: workoutRows.map((row) => row.id),
    templateIds: templateRows.map((row) => row.id),
  };
}

/**
 * SC-008, FR-090: every visible control inside `scope` is at least 44 × 44 px, and every field
 * computes to 16 px or more (a phone never zooms in). Returns nothing; fails with the offenders.
 */
export async function expectTouchFriendly(page: Page, scope: string): Promise<void> {
  const offenders = await page
    .locator(scope)
    .first()
    .evaluate((root) => {
      const controls = root.querySelectorAll<HTMLElement>(
        'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="switch"]',
      );
      const found: string[] = [];
      for (const control of controls) {
        const style = getComputedStyle(control);
        const own = control.getBoundingClientRect();
        // 1 × 1: a field's button for the keyboard (028), beside the words a finger touches.
        if (own.width <= 1 || own.height <= 1 || style.visibility === "hidden") continue;
        if (control.closest(".sr-only") !== null) continue;
        // « Modifier le titre » (028 FR-030) waits for the keyboard: a finger touches the words.
        if (control.matches(".direct-edit-open:not(:focus-visible)")) continue;
        // A stretched link (`after:absolute after:inset-0`) is tapped on its whole row.
        const after = getComputedStyle(control, "::after");
        const stretched = after.position === "absolute" && after.content !== "none";
        const holder = stretched && style.position === "static" ? control.offsetParent : null;
        const box = holder?.getBoundingClientRect() ?? own;
        const name = (control.getAttribute("aria-label") ?? control.textContent ?? "")
          .trim()
          .slice(0, 40);
        const id = control.dataset.testid ?? "";
        if (box.width < 43.5 || box.height < 43.5) {
          found.push(
            `${control.tagName.toLowerCase()} ${id} « ${name} » ${Math.round(box.width)}×${Math.round(box.height)}`,
          );
        }
        const field = ["INPUT", "SELECT", "TEXTAREA"].includes(control.tagName);
        if (field && parseFloat(style.fontSize) < 16) {
          found.push(`${control.tagName.toLowerCase()} ${id} font ${style.fontSize}`);
        }
      }
      return found;
    });
  expect.soft(offenders, `controls under 44 px or fields under 16 px in ${scope}`).toEqual([]);
}
