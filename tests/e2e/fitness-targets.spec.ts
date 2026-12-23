import { expect, test, type Page } from "@playwright/test";
import { leaveField, typeInField } from "./direct-edit-helpers";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  readLocalTemplates,
  rowAction,
  setRowTarget,
  startSession,
  t,
} from "./fitness-helpers";

/** 019 US2: sets × reps, weights, time and rest per exercise of a séance. */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const summaries = (page: Page) => page.getByTestId("fitness-session-exercise-summary");

async function buildUpperBody(page: Page): Promise<string> {
  const id = await createSession(page, "Haut du corps");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await addSessionExercise(page, "développé couché", /^Développé couché à la barre$/i);
  await addSessionExercise(page, "planche", /^Planche$/i);
  await setRowTarget(page, 0, { sets: 3, reps: "15" });
  await setRowTarget(page, 1, { sets: 3, range: ["8", "12"], load: "60", rest: "2 min" });
  await setRowTarget(page, 2, { sets: 3, duration: "45" });
  return id;
}

test("sets targets per exercise and starts the séance with them", async ({ page }) => {
  await signIn(page);
  const id = await buildUpperBody(page);
  await page.reload();
  await expect(summaries(page)).toHaveText([/^3 × 15/, /^3 × 8–12 · 60 kg/, /^3 × 45 s/]);
  await expect(summaries(page).nth(1)).toContainText("repos 2 min");

  await page.goto("/fitness/sessions");
  await expect(
    page.getByTestId("fitness-session-row").filter({ hasText: "Haut du corps" }),
  ).toContainText("3 × 15 pompes · 3 × 8–12 développé couché à la barre");

  await page.goto(`/fitness/sessions/${id}`);
  await startSession(page);
  const pompes = page.getByTestId("fitness-exercise-block-pompes");
  const bench = page.getByTestId("fitness-exercise-block-developpe-couche-barre");
  const plank = page.getByTestId("fitness-exercise-block-planche");
  await expect(pompes.getByTestId("fitness-set-row")).toHaveCount(3);
  await expect(bench.getByTestId("fitness-set-row")).toHaveCount(3);
  await expect(plank.getByTestId("fitness-set-row")).toHaveCount(3);
  await expect(pompes.getByTestId("fitness-exercise-target")).toContainText("3 × 15");
  await expect(bench.getByTestId("fitness-exercise-target")).toContainText("3 × 8–12 · 60 kg");
  await expect(plank.getByTestId("fitness-exercise-target")).toContainText("3 × 45 s");
  // The rest is information only: no countdown, no timer.
  await expect(bench.getByTestId("fitness-exercise-rest")).toHaveText("Repos 2 min");
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(plank.getByTestId("fitness-set-duration").first()).toHaveAttribute(
    "placeholder",
    "45",
  );
});

test("an invalid range keeps the last target, and the title never duplicates a séance", async ({
  page,
}) => {
  await signIn(page);
  await createSession(page, "Dos");
  await addSessionExercise(page, "développé couché", /^Développé couché à la barre$/i);
  await setRowTarget(page, 0, { sets: 3, range: ["8", "12"] });

  await page.getByTestId("fitness-session-exercise-open").first().click();
  const sheet = page.getByTestId("fitness-target-sheet");
  await sheet.getByTestId("fitness-target-reps-min").fill("12");
  await sheet.getByTestId("fitness-target-reps-max").fill("8");
  await expect(sheet.getByTestId("fitness-target-error")).toBeVisible();
  await expect(sheet.getByTestId("fitness-target-done")).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(summaries(page).first()).toHaveText(/^3 × 8–12/);

  // A blank title is never saved; typing a real one again keeps a single séance.
  await typeInField(page, "title", " ");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
  await typeInField(page, "title", "Dos et bras");
  await leaveField(page, "enter");
  await expect
    .poll(async () => (await readLocalTemplates(page)).map((row) => row.title))
    .toEqual(["Dos et bras"]);
});

test("leaving the target sheet mid-edit keeps what was typed", async ({ page }) => {
  await signIn(page);
  await createSession(page, "Jambes");
  await addSessionExercise(page, "squat", /^Squat à la barre$/i);
  await page.getByTestId("fitness-session-exercise-open").first().click();
  const sheet = page.getByTestId("fitness-target-sheet");
  await sheet.getByTestId("fitness-target-sets").fill("4");
  await sheet.getByTestId("fitness-target-fixed").click();
  await sheet.getByTestId("fitness-target-reps").fill("6");
  await page.keyboard.press("Escape");
  await expect(summaries(page).first()).toHaveText(/^4 × 6/);
  await page.reload();
  await expect(summaries(page).first()).toHaveText(/^4 × 6/);
});

test("duplicates and reorders séances", async ({ page }) => {
  await signIn(page);
  await createSession(page, "A");
  await createSession(page, "B");
  await page.goto("/fitness/sessions");
  const rows = page.getByTestId("fitness-session-row");
  const titles = () => rows.getByRole("link").allTextContents();
  await expect.poll(titles).toEqual(["A", "B"]);

  await rowAction(
    page,
    rows.filter({ hasText: "A" }).first().getByTestId("fitness-session-row-menu"),
    "fitness-session-action-duplicate",
  );
  await expect(page.getByText(t("fitness.sessions.duplicated"))).toBeVisible();
  await expect.poll(titles).toContain("A (copie)");

  const before = await titles();
  const at = before.indexOf("B");
  expect(at).toBeGreaterThan(0);
  const moved = [...before];
  [moved[at - 1], moved[at]] = [moved[at]!, moved[at - 1]!];
  await rowAction(
    page,
    rows.filter({ hasText: "B" }).getByTestId("fitness-session-row-menu"),
    "fitness-session-action-up",
  );
  await expect.poll(titles).toEqual(moved);
  await page.reload();
  await expect.poll(titles).toEqual(moved);
});

test("sets a target offline", async ({ page, context }) => {
  await signIn(page);
  await createSession(page, "Hors ligne");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await context.setOffline(true);
  await setRowTarget(page, 0, { sets: 4, reps: "12" });
  await expect(summaries(page).first()).toHaveText(/^4 × 12/);
  await expect
    .poll(async () => (await readLocalTemplates(page))[0]?.templateExercises[0])
    .toMatchObject({ exerciseId: "pompes", defaultSetCount: 4, targetReps: 12 });
  await context.setOffline(false);
});

test("« Modifier l'objectif » during a workout saves the note of the séance", async ({ page }) => {
  await signIn(page);
  const id = await createSession(page, "Poitrine");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  await setRowTarget(page, 0, { sets: 3, reps: "15" });
  await startSession(page);

  const pompes = page.getByTestId("fitness-exercise-block-pompes");
  const sheet = page.getByTestId("fitness-target-sheet");
  await rowAction(
    page,
    pompes.getByTestId("fitness-exercise-menu"),
    "fitness-exercise-action-target",
  );
  await sheet.getByTestId("fitness-target-reps").fill("12");
  await sheet.getByTestId("fitness-target-note").fill("Mains larges");
  await sheet.getByTestId("fitness-target-done").click();
  await expect(sheet).toHaveCount(0);

  // Shown under the exercise at once (019 FR-029), and not as the « Note du jour ».
  await expect(pompes.getByText("Mains larges")).toBeVisible();
  await expect(pompes.getByTestId("fitness-exercise-note")).toHaveCount(0);
  await expect(pompes.getByTestId("fitness-exercise-target")).toContainText("3 × 12");
  await expect
    .poll(
      async () =>
        (await readLocalTemplates(page)).find((row) => row.id === id)?.templateExercises[0],
    )
    .toMatchObject({ defaultSetCount: 3, targetReps: 12, notes: "Mains larges" });
  await page.reload();
  await expect(pompes.getByText("Mains larges")).toBeVisible();

  // Emptied on purpose, it goes away.
  await rowAction(
    page,
    pompes.getByTestId("fitness-exercise-menu"),
    "fitness-exercise-action-target",
  );
  await expect(sheet.getByTestId("fitness-target-note")).toHaveValue("Mains larges");
  await sheet.getByTestId("fitness-target-note").fill("");
  await sheet.getByTestId("fitness-target-done").click();
  await expect(pompes.getByText("Mains larges")).toHaveCount(0);
});
