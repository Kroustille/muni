import { expect, test, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import {
  compositionWire,
  menuAction,
  openComposition,
  parisDay,
  pushMusicPractice,
  quickAddComposition,
  reloadUntilVisible,
  sessionWire,
  signInToCompositions,
  stageButton,
  t,
  undoToast,
  waitForLocalStatus,
} from "./composition-helpers";

/**
 * 022 SC-013: axe (WCAG 2.1 AA, light and dark) on the compositions list (each tab), a
 * composition page with each sheet and the running card, and Aujourd'hui with the focus tile
 * and the stall card; 44 px targets, 16 px fields, the stepper's names and `aria-current`, the
 * checklist's `aria-pressed`, and no live region on the elapsed time.
 */

test.use({ viewport: { width: 390, height: 844 } });

const DAY_MS = 86_400_000;

async function expectTarget(locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, (await locator.getAttribute("data-testid")) ?? "target").not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.width).toBeGreaterThanOrEqual(44);
}

async function fontSize(locator: Locator): Promise<number> {
  return locator.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
}

const sheetScan = (page: Page, testId: string) =>
  expectNoSeriousA11yViolations(page, { include: `[data-testid="${testId}"]` });

test("the list and a composition page pass axe, with their sheets and the running card", async ({
  page,
}) => {
  await signInToCompositions(page);
  for (const title of ["Nuit claire", "Lumière basse", "Bruine", "Cime"]) {
    await quickAddComposition(page, title);
  }
  for (const [title, action, status] of [
    ["Lumière basse", "pause", "paused"],
    ["Bruine", "finish", "finished"],
    ["Cime", "archive", "archived"],
  ] as const) {
    await openComposition(page, title);
    await expect(page.getByTestId("composition-title")).toHaveText(title);
    await menuAction(page, action);
    await expect(undoToast(page)).toBeVisible();
    // Leave only once the write has landed: a navigation could cut it short.
    await waitForLocalStatus(page, page.url().split("/").pop()!.split("?")[0]!, status);
    await page.goto("/music-practice/compositions");
  }

  // The list, each tab.
  for (const tab of ["in_progress", "paused", "finished", "archived"]) {
    await page.getByTestId(`composition-tab-${tab}`).click();
    await expect(page.locator('[data-testid^="composition-row-"]').first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }
  await page.getByTestId("composition-tab-in_progress").click();
  expect(await fontSize(page.getByTestId("composition-quick-add-title"))).toBeGreaterThanOrEqual(
    16,
  );
  await expectTarget(page.getByTestId("composition-quick-add-submit"));

  // The page: stepper names and `aria-current`, checklist toggles.
  await openComposition(page, "Nuit claire");
  await expect(page.getByTestId("composition-stepper")).toHaveAccessibleName(
    t("musicPractice.composition.stepperLabel"),
  );
  await expect(stageButton(page, "idea")).toHaveAttribute("aria-current", "step");
  await expect(stageButton(page, "mixing")).not.toHaveAttribute("aria-current", "step");
  await expect(stageButton(page, "mixing")).toHaveAccessibleName(t("musicPractice.stage.mixing"));
  await stageButton(page, "development").click();
  const melody = page.getByTestId("composition-check-development.melody");
  await expect(melody).toHaveAttribute("aria-pressed", "false");
  await melody.click();
  await expect(melody).toHaveAttribute("aria-pressed", "true");
  await expectTarget(melody);
  await expectTarget(page.getByTestId("composition-session-start"));
  await expectTarget(page.getByTestId("composition-stuck"));
  await expectTarget(page.getByTestId("composition-menu"));
  await expectNoSeriousA11yViolations(page);

  // Sheets: log a session, « Je bloque », release, start.
  await page.getByTestId("composition-session-log").click();
  expect(await fontSize(page.getByTestId("session-duration-minutes"))).toBeGreaterThanOrEqual(16);
  expect(await fontSize(page.getByTestId("session-note"))).toBeGreaterThanOrEqual(16);
  await sheetScan(page, "session-log-sheet");
  await page.keyboard.press("Escape");

  await page.getByTestId("composition-stuck").click();
  await sheetScan(page, "stuck-sheet");
  await expectTarget(page.getByTestId("stuck-next"));
  await page.keyboard.press("Escape");

  await stageButton(page, "released").click();
  await sheetScan(page, "release-sheet");
  await page.keyboard.press("Escape");

  await page.getByTestId("composition-session-start").click();
  expect(await fontSize(page.getByTestId("session-objective"))).toBeGreaterThanOrEqual(16);
  await sheetScan(page, "session-start-sheet");
  await page.getByTestId("session-start-submit").click();

  // The running card: no live region on the elapsed time.
  const running = page.getByTestId("composition-running");
  await expect(running).toBeVisible();
  await expect(running.locator("[aria-live], [role=status], [role=timer]")).toHaveCount(0);
  await expectTarget(page.getByTestId("composition-session-end"));
  await expectNoSeriousA11yViolations(page);

  await page.getByTestId("composition-session-end").click();
  await sheetScan(page, "session-end-sheet");
});

test("Aujourd'hui with the focus tile and the stall card passes axe", async ({ page }) => {
  await signInToCompositions(page);
  const stampMs = Date.now() - 90 * DAY_MS;
  const focus = randomUUID();
  const resting = randomUUID();
  await pushMusicPractice(page, {
    compositions: [
      compositionWire({
        id: focus,
        title: "Nuit claire",
        stage: "arrangement",
        nextObjective: "caler les transitions",
        stampMs,
      }),
      compositionWire({
        id: resting,
        title: "Lumière basse",
        stage: "mixing",
        nextObjective: "finir le pont",
        stampMs,
      }),
    ],
    compositionSessions: [
      sessionWire({ compositionId: focus, date: parisDay(-2), stampMs, stage: "arrangement" }),
      sessionWire({ compositionId: resting, date: parisDay(-40), stampMs, stage: "mixing" }),
    ],
  });
  await page.goto("/");
  const stall = page.getByTestId("today-composition-stall");
  await reloadUntilVisible(page, stall);
  await expect(page.getByTestId("today-composition-focus")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  for (const id of ["resume", "pause", "later"]) {
    await expectTarget(stall.getByTestId(`today-composition-stall-${id}`));
  }
  await expectTarget(page.getByTestId("today-composition-focus-start"));
});
