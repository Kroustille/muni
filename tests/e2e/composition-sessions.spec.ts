import { expect, test, type Page } from "@playwright/test";

import { leaveField, typeInField } from "./direct-edit-helpers";
import {
  COMPOSITIONS,
  fill,
  legacyCompositionWire,
  openComposition,
  parisDay,
  parisInstant,
  pushMusicPractice,
  quickAddComposition,
  reloadUntilVisible,
  sessionRows,
  signInWithClock,
  t,
  undoToast,
} from "./composition-helpers";

/** 022 US2: sessions with one objective, on a phone, on a fake clock. */

test.use({ viewport: { width: 390, height: 844 } });

const MINUTE = 60_000;
/** A past day, so that every fake instant stays behind the server's clock. */
const DAY = parisDay(-3);

const running = (page: Page) => page.getByTestId("composition-running-heading");

/** 028: each field of a session is saved when it changes, so closing is all there is to do. */
const closeSheet = (page: Page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: t("action.close") })
    .click();

async function newComposition(page: Page, title: string): Promise<void> {
  await quickAddComposition(page, title);
  await openComposition(page, title);
}

async function setNextObjective(page: Page, text: string): Promise<void> {
  await typeInField(page, "nextObjective", text);
  await leaveField(page, "enter");
  await expect(page.getByTestId("composition-next-objective")).toContainText(text);
}

test("start with the objective, reopen 47 min later, end with the defaults (SC-002, SC-003)", async ({
  page,
}) => {
  const start = parisInstant(DAY, "20:00");
  await signInWithClock(page, start);
  await newComposition(page, "Nuit claire");
  await page.getByTestId("composition-stage-arrangement").click();
  await setNextObjective(page, "finir le break");

  // Two taps to start: « Commencer une séance », « Lancer le minuteur ».
  await page.getByTestId("composition-session-start").click();
  const startSheet = page.getByTestId("session-start-sheet");
  await expect(startSheet.getByTestId("session-objective")).toHaveValue("finir le break");
  await expect(startSheet.getByTestId("session-stage-arrangement")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await startSheet.getByTestId("session-start-submit").click();
  await expect(undoToast(page)).toContainText(t("musicPractice.session.launched"));
  await expect(page.getByTestId("composition-running")).toContainText(
    fill("musicPractice.session.objectiveLine", { objective: "finir le break" }),
  );
  // The session now carries the objective.
  await expect(page.getByTestId("composition-next-objective")).toBeHidden();

  // Close the page; 47 minutes later the card reads the stored start.
  await page.goto(COMPOSITIONS);
  await page.clock.setSystemTime(start.getTime() + 47 * MINUTE);
  await openComposition(page, "Nuit claire");
  await expect(running(page)).toHaveText(
    fill("musicPractice.session.running", { duration: "47 min" }),
  );

  // Two taps to end: « Terminer la séance », « Enregistrer la séance ».
  await page.getByTestId("composition-session-end").click();
  const endSheet = page.getByTestId("session-end-sheet");
  await expect(endSheet.getByTestId("session-duration-minutes")).toHaveValue("47");
  await endSheet.getByTestId("session-end-submit").click();
  await expect(page.getByRole("status").filter({ hasText: "Séance enregistrée" })).toHaveText(
    fill("musicPractice.session.saved", { duration: "47 min" }),
  );
  await expect(page.getByTestId("composition-running")).toHaveCount(0);
  await expect(sessionRows(page)).toHaveCount(1);
  await expect(sessionRows(page).first()).toContainText("47 min · Arrangement");
  await expect(sessionRows(page).first()).toContainText("finir le break");
  await expect(page.getByTestId("composition-status")).toContainText("dernière séance aujourd'hui");
});

test("the 90-minute line, then a timer left running asks the duration", async ({ page }) => {
  const start = parisInstant(DAY, "09:00");
  await signInWithClock(page, start);
  await newComposition(page, "Matin calme");
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-start-submit").click();
  await expect(running(page)).toHaveText(t("musicPractice.session.runningNow"));

  await page.clock.setSystemTime(start.getTime() + 95 * MINUTE);
  await page.reload();
  await expect(running(page)).toHaveText(
    fill("musicPractice.session.running", { duration: "1 h 35" }),
  );
  await expect(page.getByTestId("composition-running-good-length")).toHaveText(
    fill("musicPractice.session.goodLength", { duration: "1 h 30" }),
  );

  // Six hours later: the timer was left running.
  await page.clock.setSystemTime(start.getTime() + 6 * 60 * MINUTE);
  await page.reload();
  await expect(running(page)).toHaveText(
    fill("musicPractice.session.runningSinceToday", { time: "9 h 00" }),
  );
  await expect(page.getByTestId("composition-running-good-length")).toHaveCount(0);
  await page.getByTestId("composition-session-end").click();
  const endSheet = page.getByTestId("session-end-sheet");
  await expect(endSheet).toContainText(t("musicPractice.session.durationAsk"));
  await expect(endSheet.getByTestId("session-duration-hours")).toHaveValue("");
  await endSheet.getByTestId("session-end-submit").click();
  await expect(endSheet.getByRole("alert")).toHaveText(t("musicPractice.session.durationRequired"));
  await endSheet.getByTestId("session-duration-60").click();
  await endSheet.getByTestId("session-end-submit").click();
  await expect(sessionRows(page).first()).toContainText("1 h");
});

test("a past session, then edit and delete with « Annuler »", async ({ page }) => {
  await signInWithClock(page, parisInstant(DAY, "18:00"));
  await newComposition(page, "Pluie fine");

  await page.getByTestId("composition-session-log").click();
  const logSheet = page.getByTestId("session-log-sheet");
  await logSheet.getByTestId("session-day").fill(parisDay(-4));
  await logSheet.getByTestId("session-duration-hours").fill("1");
  await logSheet.getByTestId("session-stage-mixing").click();
  await logSheet.getByTestId("session-note").fill("la basse respire");
  await logSheet.getByTestId("session-log-submit").click();
  await expect(sessionRows(page)).toHaveCount(1);
  await expect(sessionRows(page).first()).toContainText("1 h · Mixage");
  await expect(sessionRows(page).first()).toContainText("« la basse respire »");
  await expect(page.getByTestId("composition-sessions-summary")).toHaveText("1 séance · 1 h");

  // Edit: the duration.
  await sessionRows(page).first().click();
  const editSheet = page.getByTestId("session-edit-sheet");
  await editSheet.getByTestId("session-duration-minutes").fill("20");
  await closeSheet(page);
  await expect(sessionRows(page).first()).toContainText("1 h 20 · Mixage");

  // Delete, then « Annuler ».
  await sessionRows(page).first().click();
  await page.getByTestId("session-edit-delete").click();
  await expect(sessionRows(page)).toHaveCount(0);
  await expect(undoToast(page)).toContainText(t("musicPractice.session.deleted"));
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(sessionRows(page)).toHaveCount(1);
});

test("a session already running elsewhere: « Terminer et commencer »", async ({ page }) => {
  await signInWithClock(page, parisInstant(DAY, "14:05"));
  await newComposition(page, "Première");
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toBeVisible();

  await page.goto(COMPOSITIONS);
  await newComposition(page, "Seconde");
  await page.getByTestId("composition-session-start").click();
  const busy = page.getByTestId("session-busy-sheet");
  await expect(busy).toContainText(
    fill("musicPractice.session.busyText", { title: "Première", time: "14 h 05" }),
  );
  await busy.getByTestId("session-busy-end").click();
  await page.getByTestId("session-end-sheet").getByTestId("session-end-submit").click();
  await page.getByTestId("session-start-sheet").getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toBeVisible();

  // « Reprendre » opens the running one.
  await page.goto(COMPOSITIONS);
  await openComposition(page, "Première");
  await expect(page.getByTestId("composition-running")).toHaveCount(0);
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-busy-resume").click();
  await expect(page.getByTestId("composition-title")).toHaveText("Seconde");
  await expect(page.getByTestId("composition-running")).toBeVisible();
  const runningUrl = page.url();

  // Pratiques: the Musique row says so and leads to it (022 T2242).
  await page.goto("/pratiques");
  const music = page.getByTestId("practice-entry-music-practice");
  await expect(music).toContainText(t("practices.musicPractice.ongoing"));
  await music.click();
  await expect(page).toHaveURL(runningUrl);
});

test("notes written before 022 show once each and become sessions on edit", async ({ page }) => {
  await signInWithClock(page, parisInstant(DAY, "11:00"));
  await pushMusicPractice(page, {
    compositions: [
      legacyCompositionWire({
        title: "Vieilles notes",
        status: "in_progress",
        sessionNotes: [
          { date: parisDay(-10), text: "nappe trouvée" },
          { date: parisDay(-8), text: "kick trop sec" },
          { date: parisDay(-8), text: "kick trop sec" },
        ],
      }),
    ],
  });
  const row = page
    .locator('[data-testid^="composition-row-"]')
    .filter({ hasText: "Vieilles notes" });
  await reloadUntilVisible(page, row);
  await openComposition(page, "Vieilles notes");
  await expect(sessionRows(page)).toHaveCount(3);
  await expect(sessionRows(page).filter({ hasText: "kick trop sec" })).toHaveCount(2);

  await sessionRows(page).filter({ hasText: "nappe trouvée" }).click();
  const editSheet = page.getByTestId("session-edit-sheet");
  await typeInField(page, "note", "nappe trouvée, à filtrer");
  await closeSheet(page);
  await expect(editSheet).toHaveCount(0);
  await expect(sessionRows(page)).toHaveCount(3);
  await expect(sessionRows(page).filter({ hasText: "à filtrer" })).toHaveCount(1);

  await sessionRows(page).filter({ hasText: "kick trop sec" }).first().click();
  await page.getByTestId("session-edit-delete").click();
  await expect(sessionRows(page)).toHaveCount(2);
  await page.reload();
  await expect(sessionRows(page)).toHaveCount(2);
  await expect(sessionRows(page).filter({ hasText: "nappe trouvée" })).toHaveCount(1);
});

test("a session from 23:40 to 00:50 belongs to its first day and lasts 1 h 10 (SC-012)", async ({
  page,
}) => {
  const start = parisInstant(DAY, "23:40");
  await signInWithClock(page, start);
  await newComposition(page, "Minuit passé");
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toBeVisible();

  await page.clock.setSystemTime(start.getTime() + 70 * MINUTE);
  await page.reload();
  await page.getByTestId("composition-session-end").click();
  await expect(page.getByTestId("session-duration-hours")).toHaveValue("1");
  await expect(page.getByTestId("session-duration-minutes")).toHaveValue("10");
  await page.getByTestId("session-end-submit").click();
  await expect(sessionRows(page).first()).toContainText("1 h 10");
  await expect(sessionRows(page).first()).toContainText(
    new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })
      .format(new Date(`${DAY}T12:00:00Z`))
      .replace(/^1 /, "1er "),
  );
});
