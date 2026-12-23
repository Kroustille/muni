import { expect, test, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** Signs in and waits for the service worker, so the offline reload finds the cached page. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

async function quickAdd(page: Page, testId: string, text: string): Promise<void> {
  await page.getByTestId(testId).fill(text);
  await page.getByTestId(testId).press("Enter");
  // The field empties once saved; typing the next name earlier would be wiped.
  await expect(page.getByTestId(testId)).toHaveValue("");
}

/** Every field in `scope` has an accessible name (no « mysterious empty input »). */
async function expectEveryFieldNamed(scope: Locator): Promise<void> {
  const fields = await scope.locator("input, select, textarea").all();
  expect(fields.length).toBeGreaterThan(0);
  for (const field of fields) await expect(field).toHaveAccessibleName(/\S/);
}

const historyEntries = (page: Page) => page.locator('[data-testid^="exercise-history-2"]');
const toast = (page: Page) => page.getByRole("status").filter({ hasText: t("action.cancel") });

async function openExercise(page: Page, title: string): Promise<void> {
  await page.locator('[data-testid^="exercise-row-"]').filter({ hasText: title }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test.describe("« Pratiqué aujourd'hui » on an exercise", () => {
  test("one tap, kept offline, undone, then yesterday and the days list", async ({
    page,
    context,
  }) => {
    await signInReady(page);
    await page.goto("/music-practice/apprentissage");
    await quickAdd(page, "instrument-quick-add", "Guitare");
    await quickAdd(page, "exercise-quick-add", "Impro sur la gamme de la mineur");
    await expect(page.getByTestId("exercise-search")).toHaveCount(0);
    await expectEveryFieldNamed(page.getByTestId("apprentissage-hub"));

    await openExercise(page, "Impro sur la gamme de la mineur");
    // 028: nothing is a field until it is touched.
    await expect(
      page.getByTestId("exercise-detail").locator("input, select, textarea"),
    ).toHaveCount(0);
    const today = page.getByTestId("exercise-practised-today");
    await expect(today).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("exercise-last-practised")).toHaveText(
      t("musicPractice.exercise.neverPractised"),
    );

    await today.click();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await expect(toast(page)).toContainText(t("musicPractice.exercise.practisedToast"));
    await expect(historyEntries(page)).toHaveCount(1);
    // A single instrument is never named (it would be noise).
    await expect(page.getByTestId("exercise-meta")).toHaveText("1 jour de pratique");

    // A second tap removes the day; the same day never counts twice.
    await today.click();
    await expect(today).toHaveAttribute("aria-pressed", "false");
    await expect(historyEntries(page)).toHaveCount(0);
    await today.click();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await expect(historyEntries(page)).toHaveCount(1);

    await page.reload(); // online once more, so the page itself is cached for the offline reload
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByTestId("exercise-practised-today")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(historyEntries(page)).toHaveCount(1);

      // Undo from the toast, offline.
      await page.getByTestId("exercise-practised-today").click();
      await expect(page.getByTestId("exercise-practised-today")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await page.getByTestId("exercise-practised-today").click();
      await toast(page)
        .getByRole("button", { name: t("action.cancel") })
        .click();
      await expect(page.getByTestId("exercise-practised-today")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(historyEntries(page)).toHaveCount(0);
    } finally {
      await context.setOffline(false);
    }

    await page.getByTestId("exercise-practised-yesterday").click();
    await expect(page.getByTestId("exercise-practised-yesterday")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("exercise-last-practised")).toContainText("hier");
    await page.getByTestId("exercise-practised-today").click();
    await expect(historyEntries(page)).toHaveCount(2);
    await expect(historyEntries(page).first()).toContainText("Aujourd'hui");
    await expect(historyEntries(page).nth(1)).toContainText("Hier");
    await expect(page.getByTestId("exercise-meta")).toContainText("2 jours de pratique");
  });

  test("two instruments on the same day stay two entries", async ({ page }) => {
    await signInReady(page);
    await page.goto("/music-practice/apprentissage");
    await quickAdd(page, "instrument-quick-add", "Guitare");
    await quickAdd(page, "instrument-quick-add", "Piano");
    await quickAdd(page, "exercise-quick-add", "Arpèges");

    // The hub row asks which instrument (the exercise has none).
    const row = page.locator("li").filter({ has: page.getByRole("link", { name: /Arpèges/ }) });
    await row.locator('[data-testid^="exercise-row-practised-"]').click();
    const chooser = page.getByRole("group", { name: t("musicPractice.exercise.whichInstrument") });
    await chooser.getByRole("button", { name: "Guitare" }).click();
    await expect(chooser).toHaveCount(0);
    await expect(row.locator('[data-testid^="exercise-row-practised-"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await openExercise(page, "Arpèges");
    await expect(page.getByTestId("exercise-practised-today")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("exercise-add-note").click();
    const form = page.getByTestId("exercise-practice-form");
    await form.getByRole("radio", { name: "Piano" }).click();
    await form.getByLabel(t("musicPractice.exercise.formNote")).fill("essayé en dorien");
    await expectEveryFieldNamed(page.getByTestId("exercise-detail"));
    await form.getByTestId("exercise-form-save").click();

    await expect(historyEntries(page)).toHaveCount(2);
    await expect(historyEntries(page).filter({ hasText: "Guitare" })).toHaveCount(1);
    const piano = historyEntries(page).filter({ hasText: "Piano" });
    await expect(piano).toContainText("essayé en dorien");

    // Removing the piano day leaves the guitar one.
    await piano.getByRole("button").click();
    await expect(historyEntries(page)).toHaveCount(1);
    await expect(historyEntries(page).first()).toContainText("Guitare");

    // One log per day and instrument in « Dernières séances ».
    await page.goto("/music-practice/apprentissage");
    await expect(page.locator('[data-testid^="recent-log-"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="recent-log-"]').first()).toContainText(
      "Arpèges · Guitare",
    );
  });
});
