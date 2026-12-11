import { expect, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";

/** 019 flows: « Nouvelle séance », the séance page, the Objectif sheet and the workout page. */

export const t = (key: keyof typeof fr): string => fr[key];

/** « Nouvelle séance » from Tes séances; lands on the new séance page and returns its id. */
export async function createSession(page: Page, title: string): Promise<string> {
  await page.goto("/fitness/sessions");
  await page.getByTestId("fitness-new-session").click();
  await page.getByTestId("fitness-new-session-title").fill(title);
  await page.getByTestId("fitness-new-session-create").click();
  await expect(page).toHaveURL(/\/fitness\/sessions\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("fitness-session-title")).toHaveValue(title);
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

export async function addSessionExercise(page: Page, search: string, name: RegExp): Promise<void> {
  await pickExercise(page, page.getByTestId("fitness-session-add-exercise"), search, name);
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
