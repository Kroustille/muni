import { expect, test, type Page } from "@playwright/test";

import {
  fill,
  openComposition,
  quickAddComposition,
  sessionRows,
  signInToCompositions,
  t,
} from "./composition-helpers";

/** 022 US4: « Je bloque », one approach at a time. */

test.use({ viewport: { width: 390, height: 844 } });

const APPROACHES = [
  "loop_eight_bars",
  "reference_track",
  "other_element",
  "separate_sound_design",
  "take_break",
] as const;

const sheet = (page: Page) => page.getByTestId("stuck-sheet");
const shows = (page: Page, id: (typeof APPROACHES)[number]) =>
  expect(sheet(page).getByTestId(`stuck-approach-${id}`)).toBeVisible();
const approachLine = (name: string) =>
  fill("musicPractice.session.approachLine", { approach: name });

test("walk the approaches, try one, note one, and rest", async ({ page }) => {
  await signInToCompositions(page);
  await quickAddComposition(page, "Nuit claire");
  await openComposition(page, "Nuit claire");

  // No history: the first approach, then « Autre approche » walks all five and wraps.
  await page.getByTestId("composition-stuck").click();
  await shows(page, "loop_eight_bars");
  await expect(sheet(page).getByTestId("stuck-position")).toHaveText("1 sur 5");
  for (const id of [...APPROACHES.slice(1), APPROACHES[0]]) {
    await sheet(page).getByTestId("stuck-next").click();
    await shows(page, id);
  }

  // « J'essaie »: the start sheet with the approach's objective, recorded on the session.
  await sheet(page).getByTestId("stuck-try").click();
  const start = page.getByTestId("session-start-sheet");
  await expect(start.getByTestId("session-objective")).toHaveValue(
    t("musicPractice.approach.loop_eight_bars.objective"),
  );
  await expect(start).toContainText(approachLine("Boucle 8 mesures"));
  await start.getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toContainText(
    approachLine("Boucle 8 mesures"),
  );
  await page.getByTestId("composition-session-end").click();
  const end = page.getByTestId("session-end-sheet");
  await expect(end.getByTestId("session-note")).toHaveAttribute(
    "placeholder",
    t("musicPractice.session.notePlaceholderApproach"),
  );
  await end.getByTestId("session-note").fill("la boucle tient");
  await end.getByTestId("session-end-submit").click();
  await expect(sessionRows(page).first()).toContainText(approachLine("Boucle 8 mesures"));

  // Reopened, it starts after the last approach tried.
  await page.getByTestId("composition-stuck").click();
  await shows(page, "reference_track");

  // « Noter un essai »: a session with the approach and the note, no duration.
  await sheet(page).getByTestId("stuck-note").click();
  await sheet(page).getByTestId("stuck-note-text").fill("comparé avec un morceau calme");
  await sheet(page).getByTestId("stuck-note-submit").click();
  await expect(sessionRows(page)).toHaveCount(2);
  // Same day: the timer session comes first, a session without a start after it (FR-032).
  const noted = sessionRows(page).nth(1);
  await expect(noted).toContainText(approachLine("Une référence"));
  await expect(noted).toContainText("comparé avec un morceau calme");
  await expect(noted).not.toContainText(" min");

  // « Faire une pause »: nothing starts, a kind word.
  // The timer session of the same day still counts as the latest (start first, contract
  // § Approach order), so « Une référence » comes first again.
  await page.getByTestId("composition-stuck").click();
  await shows(page, "reference_track");
  for (let step = 0; step < 3; step += 1) await sheet(page).getByTestId("stuck-next").click();
  await shows(page, "take_break");
  await sheet(page).getByTestId("stuck-try").click();
  await expect(page.getByRole("status").filter({ hasText: "Bonne pause" })).toHaveText(
    t("musicPractice.stuck.breakToast"),
  );
  await expect(page.getByTestId("composition-running")).toHaveCount(0);
  await expect(sessionRows(page)).toHaveCount(2);
});

test("« J'essaie » during a session records the approach and fills an empty objective", async ({
  page,
}) => {
  await signInToCompositions(page);
  await quickAddComposition(page, "Lumière basse");
  await openComposition(page, "Lumière basse");
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-start-submit").click();
  const running = page.getByTestId("composition-running");
  await expect(running).toBeVisible();

  await running.getByTestId("composition-stuck").click();
  await sheet(page).getByTestId("stuck-next").click();
  await shows(page, "reference_track");
  await sheet(page).getByTestId("stuck-try").click();
  await expect(running).toContainText(approachLine("Une référence"));
  await expect(running).toContainText(
    fill("musicPractice.session.objectiveLine", {
      objective: t("musicPractice.approach.reference_track.objective"),
    }),
  );
  await expect(page.getByTestId("session-start-sheet")).toHaveCount(0);
});
