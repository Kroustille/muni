import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn } from "./list-helpers";
import { seedWorkoutHistory, t, type SeedWorkout } from "./fitness-helpers";

/** 019 US5: the curve, its target steps and the records of one exercise (FR-050 to FR-053). */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const BENCH = "developpe-couche-barre";
const BENCH_NAME = "Développé couché à la barre";

/** The local date `days` days ago (YYYY-MM-DD). */
function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const LOADS = [55, 55, 57.5, 57.5, 60, 60, 62.5, 62.5, 65, 65, 67.5, 70];

/** Twelve weekly bench séances, oldest first, whose target moved from 55 to 60 to 65 kg. */
const benchHistory = (): SeedWorkout[] =>
  LOADS.map((load, index) => ({
    calendarDate: daysAgo((LOADS.length - index) * 7),
    exercises: [
      {
        exerciseId: BENCH,
        nameFrSnapshot: BENCH_NAME,
        target: { sets: 3, reps: 8, repsMax: 12, loadKg: index < 4 ? 55 : index < 8 ? 60 : 65 },
        sets: [
          { chargeKg: 30, reps: 10, done: true, warmup: true },
          { chargeKg: load, reps: 10, done: true },
          { chargeKg: load, reps: 10, done: true },
          { chargeKg: load, reps: 9, done: true },
        ],
      },
    ],
  }));

const plain = (text: string | null) => (text ?? "").replace(/ | /gu, " ");
const progression = (page: Page) => page.getByTestId("fitness-progression");
const points = (page: Page) => page.getByTestId("fitness-progression-point");

test("a workout's exercise opens its curve, target steps and records (SC-009)", async ({
  page,
  context,
}) => {
  await signIn(page);
  await seedWorkoutHistory(page, benchHistory(), [
    {
      title: "Haut du corps",
      rows: [
        {
          exerciseId: BENCH,
          key: "0b8f6a1e-1c2d-4e3f-8a9b-0c1d2e3f4a5b",
          defaultSetCount: 3,
          targetReps: 8,
          targetRepsMax: 12,
          targetLoadKg: 70,
        },
      ],
    },
  ]);

  // History → the workout → its exercise name: the curve in two taps from the workout list.
  await page.goto("/fitness/history");
  await page.getByTestId("fitness-history-row").first().getByRole("link").first().click();
  await page.getByRole("link", { name: BENCH_NAME }).click();
  await expect(page).toHaveURL(`/fitness/exercises/${BENCH}/progression`);
  await expect(progression(page).getByRole("heading", { level: 1 })).toHaveText(BENCH_NAME);

  // Estimated max first: twelve points, the target in three steps, the current one labelled.
  await expect(page.getByTestId("fitness-progression-metric-e1rm")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(points(page)).toHaveCount(12);
  const target = page.getByTestId("fitness-progression-target");
  await expect(target).toHaveCount(1);
  expect((await target.getAttribute("d"))?.match(/M|L/g)?.length).toBe(6);
  // The line sits at what 65 kg × 8–12 is worth in estimated max (91 kg); the label says the
  // target as the séance states it, never that converted figure.
  await expect(page.getByTestId("fitness-progression-current")).toHaveText(
    "Objectif 3 × 8–12 · 65 kg",
  );
  expect(plain(await page.getByTestId("fitness-progression-summary").textContent())).toMatch(
    /^De 73 kg à 93 kg depuis le /,
  );
  await expect(page.getByTestId("fitness-progression-table").locator("tbody tr")).toHaveCount(12);

  // Weight: the same séances in kilos.
  await page.getByTestId("fitness-progression-metric-heaviest").click();
  await expect(points(page)).toHaveCount(12);
  await expect(page.getByTestId("fitness-progression-summary")).toContainText(/De 55 kg à 70 kg/);
  await expect(page.getByTestId("fitness-progression-current")).toHaveText(
    "Objectif 3 × 8–12 · 65 kg",
  );

  // Records with their date, the séance's current target, the séances newest first.
  await expect(page.getByTestId("fitness-progression-record-heaviest")).toContainText("70 kg");
  await expect(page.getByTestId("fitness-progression-record-e1rm")).toContainText("93,3 kg");
  await expect(page.getByTestId("fitness-progression-record-repsAtLoad")).toContainText(
    /10 rép\. à 70 kg/,
  );
  await expect(page.getByTestId("fitness-progression-target-row")).toContainText(
    /Haut du corps.*3 × 8–12 · 70 kg/,
  );
  const sessions = page.getByTestId("fitness-progression-session");
  await expect(sessions).toHaveCount(12);
  expect(plain(await sessions.first().textContent())).toContain("70 kg × 10, 10, 9");

  await expectNoSeriousA11yViolations(page);

  // Everything comes from the device: an offline reload draws the same curve.
  await page.reload();
  await expect(points(page)).toHaveCount(12);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(points(page)).toHaveCount(12);
    await expect(page.getByTestId("fitness-progression-record-heaviest")).toContainText("70 kg");
  } finally {
    await context.setOffline(false);
  }

  // A séance of the list opens that workout.
  await sessions.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/fitness\/workout\/[0-9a-f-]{36}$/);
});

test("Exercices lists what was logged; bodyweight, single and archived exercises", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/fitness/exercises");
  await expect(page.getByTestId("fitness-exercises-empty")).toHaveText(
    t("fitness.exercises.empty"),
  );

  await seedWorkoutHistory(page, [
    {
      calendarDate: daysAgo(14),
      exercises: [
        {
          exerciseId: "pompes",
          nameFrSnapshot: "Pompes",
          sets: [
            { reps: 12, done: true },
            { reps: 12, done: true },
          ],
        },
        {
          exerciseId: "ancien-mouvement",
          nameFrSnapshot: "Vieux mouvement",
          sets: [{ chargeKg: 20, reps: 10, done: true }],
        },
      ],
    },
    {
      calendarDate: daysAgo(7),
      exercises: [
        {
          exerciseId: "pompes",
          nameFrSnapshot: "Pompes",
          sets: [
            { reps: 15, done: true },
            { reps: 15, done: true },
            { reps: 15, done: true },
          ],
        },
      ],
    },
    {
      calendarDate: daysAgo(2),
      exercises: [
        {
          exerciseId: "planche",
          nameFrSnapshot: "Planche",
          sets: [{ durationSeconds: 45, done: true }],
        },
      ],
    },
  ]);

  // By last use, with the best set of the last séance.
  await page.goto("/fitness");
  await page.getByTestId("fitness-exercises-link").click();
  const rows = page.getByTestId("fitness-exercises-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Planche");
  await expect(rows.nth(1)).toContainText("Pompes");
  await expect(rows.nth(1)).toContainText("3 × 15");
  await expect(rows.nth(2)).toContainText("Vieux mouvement");
  await page.getByTestId("fitness-exercises-search").fill("pomp");
  await expect(rows).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);

  // Bodyweight: best set and total.
  await rows.first().getByRole("link").click();
  await expect(page).toHaveURL("/fitness/exercises/pompes/progression");
  await expect(page.getByRole("tab")).toHaveText([
    t("fitness.progression.metric.bestReps"),
    t("fitness.progression.metric.totalReps"),
  ]);
  await expect(points(page)).toHaveCount(2);
  await expect(page.getByTestId("fitness-progression-summary")).toContainText(
    /De 12 rép\. à 15 rép\./,
  );
  await page.getByTestId("fitness-progression-metric-totalReps").click();
  await expect(page.getByTestId("fitness-progression-summary")).toContainText(
    /De 24 rép\. à 45 rép\./,
  );
  await expect(page.getByTestId("fitness-progression-record-mostReps")).toContainText("15 rép.");
  await page.getByTestId("fitness-progression-back").click();
  await expect(page).toHaveURL("/fitness/exercises");

  // A single séance: no curve yet, and no tabs for a timed exercise.
  await page.goto("/fitness/exercises/planche/progression");
  await expect(page.getByTestId("fitness-progression-chart-empty")).toHaveText(
    t("fitness.progression.empty"),
  );
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByTestId("fitness-progression-record-longestHold")).toContainText("45 s");

  // Gone from the catalog: its logged name and « exercice archivé ».
  await page.goto("/fitness/exercises/ancien-mouvement/progression");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vieux mouvement");
  await expect(page.getByTestId("fitness-progression-archived")).toHaveText(
    t("fitness.progression.archived"),
  );
});

test("100 séances draw in under a second at 4× CPU slowdown", async ({ page }) => {
  await signIn(page);
  const history: SeedWorkout[] = Array.from({ length: 100 }, (_, index) => ({
    calendarDate: daysAgo((100 - index) * 3),
    exercises: [
      {
        exerciseId: BENCH,
        nameFrSnapshot: BENCH_NAME,
        target: { sets: 3, reps: 8, repsMax: 12, loadKg: 50 + Math.floor(index / 10) * 2.5 },
        sets: [1, 2, 3].map(() => ({ chargeKg: 50 + (index % 20), reps: 8, done: true })),
      },
    ],
  }));
  await seedWorkoutHistory(page, history);
  await page.goto("/fitness/exercises");
  await expect(page.getByTestId("fitness-exercises-row")).toHaveCount(1);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const elapsed = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const started = performance.now();
        const drawn = () =>
          document.querySelectorAll('[data-testid="fitness-progression-point"]').length === 100;
        const check = () =>
          drawn() ? resolve(performance.now() - started) : requestAnimationFrame(check);
        document.querySelector<HTMLElement>('[data-testid="fitness-exercises-row"] a')!.click();
        requestAnimationFrame(check);
      }),
  );
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  test.info().annotations.push({ type: "render-ms", description: elapsed.toFixed(0) });
  console.log(`progression: 100 séances drawn in ${elapsed.toFixed(0)} ms at 4× CPU`);
  expect(elapsed).toBeLessThan(1_000);
});
