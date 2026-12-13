import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { signIn } from "./list-helpers";
import {
  compositionWire,
  fill,
  menuAction,
  parisDay,
  parisInstant,
  pushMusicPractice,
  reloadUntilVisible,
  sessionWire,
  t,
  undoToast,
} from "./composition-helpers";

/** 022 US3: one composition in focus on Aujourd'hui (SC-002, Aujourd'hui part). */

test.use({ viewport: { width: 390, height: 844 } });

const DAY_MS = 86_400_000;
/** A fake today 30 days back, so that the later jump of 25 days stays behind the server. */
const TODAY = parisDay(-30);
const before = (days: number) => parisDay(-30 - days);

const tile = (page: Page) => page.getByTestId("today-composition-focus");
const tileTitle = (page: Page) => page.getByTestId("today-composition-focus-title");

async function openToday(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
}

test("the tile follows recent work, a pin, a running session, and leaves after 3 weeks", async ({
  page,
}) => {
  const start = parisInstant(TODAY, "09:00");
  await signIn(page);
  await page.clock.install({ time: start });
  await page.goto("/");

  const stampMs = start.getTime() - 60 * DAY_MS;
  const ids = { a: randomUUID(), b: randomUUID(), c: randomUUID() };
  await pushMusicPractice(page, {
    compositions: [
      compositionWire({
        id: ids.a,
        title: "Alpha",
        stage: "mixing",
        nextObjective: "caler les transitions",
        stampMs,
      }),
      compositionWire({ id: ids.b, title: "Bruine", stage: "arrangement", stampMs }),
      compositionWire({ id: ids.c, title: "Cime", stage: "idea", stampMs }),
    ],
    compositionSessions: [
      sessionWire({ compositionId: ids.a, date: before(2), stampMs, stage: "mixing" }),
      sessionWire({ compositionId: ids.b, date: before(5), stampMs, stage: "arrangement" }),
    ],
  });

  // A: the latest activity, with its next objective.
  await openToday(page);
  await reloadUntilVisible(page, tileTitle(page).filter({ hasText: "Alpha" }));
  await expect(tile(page)).toContainText(t("musicPractice.stage.mixing"));
  await expect(tile(page)).toContainText(
    fill("today.composition.nextObjective", { objective: "caler les transitions" }),
  );
  await expect(page.getByTestId("today-in-progress")).toBeVisible();

  // Pin B: the tile follows.
  await page.goto(`/music-practice/compositions/${ids.b}`);
  await menuAction(page, "pin");
  await expect(undoToast(page)).toContainText(t("musicPractice.composition.toast.pinned"));
  await openToday(page);
  await expect(tileTitle(page)).toHaveText("Bruine");
  await expect(
    tile(page).getByRole("img", { name: t("musicPractice.composition.pinned") }),
  ).toBeVisible();
  await expect(tile(page)).toContainText(
    fill("musicPractice.composition.lastSession", { when: "il y a 5 jours" }),
  );

  // A running session on C wins over the pin.
  await page.goto(`/music-practice/compositions/${ids.c}`);
  await page.getByTestId("composition-session-start").click();
  await page.getByTestId("session-objective").fill("trouver le motif");
  await page.getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toBeVisible();
  await openToday(page);
  await expect(tileTitle(page)).toHaveText("Cime");
  await expect(page.getByTestId("today-composition-focus-running")).toHaveText(
    t("musicPractice.session.runningNow"),
  );
  await expect(tile(page)).toContainText(
    fill("musicPractice.session.objectiveLine", { objective: "trouver le motif" }),
  );

  // « Terminer » opens the end sheet; the session is dropped, so C is not started again.
  await page.getByTestId("today-composition-focus-end").click();
  await expect(page.getByTestId("session-end-sheet")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/music-practice/compositions/${ids.c}$`));
  await page.getByTestId("session-end-delete").click();
  await expect(undoToast(page)).toContainText(t("musicPractice.session.deleted"));
  await openToday(page);
  await expect(tileTitle(page)).toHaveText("Bruine");

  // Unpin: A again.
  await page.goto(`/music-practice/compositions/${ids.b}`);
  await menuAction(page, "unpin");
  await expect(undoToast(page)).toContainText(t("musicPractice.composition.toast.unpinned"));
  await openToday(page);
  await expect(tileTitle(page)).toHaveText("Alpha");

  // From Aujourd'hui, a session starts in two taps (SC-002: at most three).
  await page.getByTestId("today-composition-focus-start").click();
  const startSheet = page.getByTestId("session-start-sheet");
  await expect(startSheet.getByTestId("session-objective")).toHaveValue("caler les transitions");
  await startSheet.getByTestId("session-start-submit").click();
  await expect(page.getByTestId("composition-running")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/music-practice/compositions/${ids.a}$`));
  await openToday(page);
  await expect(tileTitle(page)).toHaveText("Alpha");
  await page.getByTestId("today-composition-focus-end").click();
  await page.getByTestId("session-end-submit").click();
  await expect(page.getByTestId("composition-running")).toHaveCount(0);

  // 25 days later nothing is recent and nothing is pinned: no tile, no « En cours ».
  await page.clock.setSystemTime(start.getTime() + 25 * DAY_MS);
  await openToday(page);
  await expect(tile(page)).toHaveCount(0);
  await expect(page.getByTestId("today-in-progress")).toHaveCount(0);
});
