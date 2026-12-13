import { expect, test, type Page } from "@playwright/test";
import { formatUpcomingDayFr } from "../../src/components/fitness/fitness-format";
import { signIn } from "./list-helpers";
import {
  addSessionExercise,
  createSession,
  finishWorkout,
  planSession,
  rowAction,
  t,
  tPlural,
  weekDayCells,
} from "./fitness-helpers";

/**
 * 019 US6: Planifier from a séance page, « Prévu » on the Sport home, Passer and Retirer du
 * planning with Annuler, the week strip's fait / prévu / passé days, and the Aujourd'hui tile.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const pad = (value: number) => String(value).padStart(2, "0");
const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * The browser's clock on the latest Wednesday (today when it is one), so « Demain » and
 * « Samedi » fall in the week the strip shows whatever day the suite runs. Only `Date` is fixed:
 * timers keep running, and the time of day stays the real one.
 */
async function onWednesday(page: Page): Promise<{ today: string; plus: (days: number) => string }> {
  const now = new Date();
  const wednesday = new Date(now);
  wednesday.setDate(now.getDate() - ((now.getDay() - 3 + 7) % 7));
  await page.clock.setFixedTime(wednesday);
  const plus = (days: number) => {
    const day = new Date(wednesday);
    day.setDate(wednesday.getDate() + days);
    return dateKey(day);
  };
  return { today: dateKey(wednesday), plus };
}

const cell = (page: Page, date: string) =>
  page.getByTestId("fitness-week-day").and(page.locator(`[data-date="${date}"]`));
const plannedRows = (page: Page) => page.getByTestId("fitness-planned-row");

async function seance(page: Page, title: string, search: string, name: RegExp): Promise<string> {
  const id = await createSession(page, title);
  await addSessionExercise(page, search, name);
  return id;
}

test("Planifier, Prévu, Passer and Retirer du planning draw the week (US6)", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { today, plus } = await onWednesday(page);
  const tomorrow = plus(1);
  const saturday = plus(3);

  // Planifier « Haut du corps » tomorrow, « Jambes » today and on Saturday.
  const upper = await seance(page, "Haut du corps", "pompes", /^Pompes$/i);
  await planSession(page, "tomorrow");
  await expect(page.getByText(t("fitness.planned.added"))).toBeVisible();
  const upcoming = page.getByTestId("fitness-session-upcoming");
  await expect(upcoming).toContainText(t("fitness.planned.tomorrow"));
  await seance(page, "Jambes", "squat", /^Squat à la barre$/i);
  await planSession(page, { date: saturday });
  await planSession(page, "today");
  await expect(upcoming.getByRole("listitem")).toHaveCount(2);
  await expect(upcoming.getByRole("listitem").first()).toContainText(t("fitness.planned.today"));
  await expect(upcoming.getByRole("listitem").nth(1)).toContainText(
    formatUpcomingDayFr(saturday, today),
  );

  // The home: today's séance on top, the next days in « Prévu ».
  await page.goto("/fitness");
  const todayCard = page.getByTestId("fitness-today-planned");
  await expect(todayCard).toContainText("Jambes");
  await expect(plannedRows(page)).toHaveText([
    `${t("fitness.planned.tomorrow")} · Haut du corps`,
    `${formatUpcomingDayFr(saturday, today)} · Jambes`,
  ]);
  await expect(cell(page, tomorrow)).toHaveAttribute("data-state", "planned");
  await expect(cell(page, saturday)).toHaveAttribute("data-state", "planned");
  await expect(cell(page, today)).toHaveAttribute("data-state", "planned");
  await expect(weekDayCells(page)).toHaveCount(7);

  // Passer today's, then Annuler, then Passer for good: today reads « passé ».
  await todayCard.getByTestId("fitness-skip-session").click();
  await expect(cell(page, today)).toHaveAttribute("data-state", "skipped");
  await expect(todayCard).toHaveCount(0);
  await page.getByRole("button", { name: t("action.undo") }).click();
  await expect(todayCard).toBeVisible();
  await expect(cell(page, today)).toHaveAttribute("data-state", "planned");
  await todayCard.getByTestId("fitness-skip-session").click();
  await expect(cell(page, today)).toHaveAttribute("data-state", "skipped");
  await expect(cell(page, today)).toHaveAttribute(
    "aria-label",
    new RegExp(`aujourd'hui : ${tPlural("fitness.week.skipped", 1)}$`),
  );

  // A séance libre today: the day is « fait », and the week counts it.
  await page.getByTestId("fitness-free-workout").click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  await finishWorkout(page);
  await page.goto("/fitness");
  await expect(cell(page, today)).toHaveAttribute("data-state", "done");
  await expect(page.getByTestId("fitness-week-count")).toHaveText(
    tPlural("fitness.home.weekCount", 1),
  );
  await expect(cell(page, today)).toHaveAttribute(
    "aria-label",
    new RegExp(`${tPlural("fitness.week.done", 1)}, ${tPlural("fitness.week.skipped", 1)}$`),
  );

  // Offline, Retirer du planning tomorrow's, then Annuler: nothing needs the network.
  await context.setOffline(true);
  try {
    await rowAction(
      page,
      plannedRows(page).first().getByTestId("fitness-planned-menu"),
      "fitness-planned-action-remove",
    );
    await expect(plannedRows(page)).toHaveCount(1);
    await expect(cell(page, tomorrow)).toHaveAttribute("data-state", "none");
    await page.getByRole("button", { name: t("action.undo") }).click();
    await expect(plannedRows(page)).toHaveCount(2);
    await expect(cell(page, tomorrow)).toHaveAttribute("data-state", "planned");
    await rowAction(
      page,
      plannedRows(page).first().getByTestId("fitness-planned-menu"),
      "fitness-planned-action-remove",
    );
    await expect(plannedRows(page)).toHaveCount(1);
  } finally {
    await context.setOffline(false);
  }

  // The séance page lists what is left: « Haut du corps » has nothing planned any more.
  await page.goto(`/fitness/sessions/${upper}`);
  await expect(page.getByTestId("fitness-session-title")).toHaveValue("Haut du corps");
  await expect(page.getByTestId("fitness-session-upcoming")).toHaveCount(0);
});

test("a séance planned today starts from « Prévu », or from Aujourd'hui, then resumes there", async ({
  page,
}) => {
  await signIn(page);
  const { today } = await onWednesday(page);
  await seance(page, "Haut du corps", "pompes", /^Pompes$/i);
  await planSession(page, "today");
  await seance(page, "Jambes", "squat", /^Squat à la barre$/i);
  await planSession(page, "today");

  // Two séances today: the first on top, the second in « Prévu » with Commencer and Passer.
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-today-planned")).toContainText("Haut du corps");
  const second = plannedRows(page).first();
  await expect(second).toHaveText(new RegExp(`${t("fitness.planned.today")} · Jambes`));
  await second.getByTestId("fitness-planned-menu").click();
  await expect(page.getByTestId("fitness-planned-action-skip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("fitness-planned-actions")).toHaveCount(0);

  // Aujourd'hui › En cours: the séance planned today, with Commencer.
  await page.goto("/");
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
  const tile = page.getByTestId("today-in-progress-workout");
  await expect(tile).toContainText("Haut du corps");
  await expect(tile).toContainText(t("today.inProgress.workoutPlanned"));
  await tile.getByRole("button", { name: t("fitness.action.start") }).click();
  await expect(page.getByTestId("fitness-workout-editor")).toHaveAttribute("data-mode", "live");
  await expect(page.getByTestId("fitness-workout-title")).toHaveText("Haut du corps");
  const workoutUrl = page.url();

  // Back on Aujourd'hui, the same séance is « en cours » with Reprendre.
  await page.goto("/");
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
  await expect(tile).toContainText(t("today.inProgress.workoutLive"));
  await tile.getByRole("link", { name: t("fitness.home.resume.action") }).click();
  await expect(page).toHaveURL(workoutUrl);
  await finishWorkout(page);

  // Done: « Jambes » is the one left today, on Aujourd'hui and on the Sport home.
  await page.goto("/");
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
  await expect(tile).toContainText("Jambes");
  await page.goto("/fitness");
  await expect(page.getByTestId("fitness-today-planned")).toContainText("Jambes");
  await expect(plannedRows(page)).toHaveCount(0);
  await expect(cell(page, today)).toHaveAttribute("data-state", "done");
  await page.getByTestId("fitness-today-planned").getByTestId("fitness-start-session").click();
  await expect(page.getByTestId("fitness-workout-title")).toHaveText("Jambes");
});
