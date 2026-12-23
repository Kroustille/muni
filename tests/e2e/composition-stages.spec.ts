import { expect, test } from "@playwright/test";

import {
  COMPOSITIONS,
  fill,
  legacyCompositionWire,
  menuAction,
  openComposition,
  openSecondDevice,
  parisDay,
  pushMusicPractice,
  quickAddComposition,
  reloadUntilVisible,
  signInToCompositions,
  stageButton,
  stageHeading,
  t,
  undoToast,
} from "./composition-helpers";

/** 022 US1: stages and checklists, offline, on a phone (SC-001). */

test.use({ viewport: { width: 390, height: 844 } });

test("stages, checklist, own item and release offline; a second device after sync", async ({
  page,
  context,
  browser,
}) => {
  await signInToCompositions(page);
  // The worker's first install fails if the network goes while it stores the app (no worker
  // then until the next load), and the offline reload below needs it: let it finish first.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // Quick add offline: a title only, « Idée », « En cours ».
  await context.setOffline(true);
  try {
    const row = await quickAddComposition(page, "Esquisse hors ligne");
    await expect(page.getByTestId("composition-group-idea")).toContainText("Esquisse hors ligne");
    await expect(row).toContainText(
      fill("musicPractice.composition.addedMeta", { when: "aujourd'hui" }),
    );
  } finally {
    await context.setOffline(false);
  }

  // A page never opened is fetched once online (dynamic routes are not precached), then the
  // whole story runs offline on it.
  await quickAddComposition(page, "Nuit claire");
  await openComposition(page, "Nuit claire");
  // The offline reload below needs this page in the service worker's cache: wait until the
  // worker controls the page, reload through it, then until the page is stored (a busy CI
  // runner could go offline before either, and the reload failed with net::ERR_FAILED).
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  await expect(page.getByTestId("composition-title")).toHaveText("Nuit claire");
  await page.waitForFunction(async () => (await caches.match(location.href)) !== undefined);

  await context.setOffline(true);
  try {
    await expect(stageButton(page, "idea")).toHaveAttribute("aria-current", "step");
    await expect(stageButton(page, "sound_design")).toHaveAccessibleName(
      fill("musicPractice.stage.optional", { stage: t("musicPractice.stage.sound_design") }),
    );

    // « Étape suivante » and the stepper: one tap each (SC-001).
    await page.getByTestId("composition-next-stage").click();
    await expect(stageHeading(page)).toHaveText("Développement · 0 sur 5");
    await expect(page.getByTestId("composition-next-stage")).toHaveText(
      fill("musicPractice.stage.next", { stage: "Arrangement" }),
    );
    await stageButton(page, "arrangement").click();
    await expect(stageHeading(page)).toHaveText("Arrangement · 0 sur 4");
    await stageButton(page, "development").click();
    await expect(stageHeading(page)).toHaveText("Développement · 0 sur 5");

    // Undo a stage change.
    await stageButton(page, "mixing").click();
    await expect(undoToast(page)).toContainText(
      fill("musicPractice.stage.changed", { stage: "Mixage" }),
    );
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(stageHeading(page)).toHaveText("Développement · 0 sur 5");

    // Two ticks, one tap each.
    await page.getByTestId("composition-check-development.melody").click();
    await page.getByTestId("composition-check-development.drums").click();
    await expect(page.getByTestId("composition-check-development.melody")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(stageHeading(page)).toHaveText("Développement · 2 sur 5");

    // An own item.
    await page.getByTestId("composition-check-add").click();
    await page.getByTestId("check-add-label").fill("Voix du refrain calée");
    await page.getByTestId("check-add-submit").click();
    await expect(page.getByTestId("composition-stage")).toContainText("Voix du refrain calée");
    await expect(stageHeading(page)).toHaveText("Développement · 2 sur 6");

    // « Sorti »: two taps (stepper, then the day); a date beyond a year is refused.
    await stageButton(page, "released").click();
    const sheet = page.getByTestId("release-sheet");
    await sheet.getByTestId("release-sheet-other").click();
    await sheet.getByTestId("release-sheet-input").fill(parisDay(400));
    await expect(sheet.getByRole("alert")).toHaveText(t("musicPractice.release.tooFar"));
    await sheet.getByTestId("release-sheet-input").fill(parisDay(-2));
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).click();
    await expect(page.getByTestId("composition-status")).toContainText("Sorti le");
    await expect(stageButton(page, "released")).toHaveAttribute("aria-current", "step");
    // The header says « Sorti le … »; no empty « Sorti » heading under the stepper.
    await expect(stageHeading(page)).toHaveCount(0);

    // Back to Master: the release date goes, the composition stays « Terminée ».
    await stageButton(page, "mastering").click();
    await expect(page.getByTestId("composition-status")).toContainText("Terminée le");
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(page.getByTestId("composition-status")).toContainText("Sorti le");

    // Everything is on the device.
    await page.reload();
    await expect(page.getByTestId("composition-status")).toContainText("Sorti le");
    await stageButton(page, "development").click();
    await expect(page.getByTestId("composition-check-development.drums")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("composition-stage")).toContainText("Voix du refrain calée");
  } finally {
    await context.setOffline(false);
  }

  // A second device shows the same after one sync.
  const second = await openSecondDevice(browser, page);
  try {
    await second.page.goto(COMPOSITIONS);
    await reloadUntilVisible(
      second.page,
      second.page.getByTestId("composition-group-idea").filter({ hasText: "Esquisse hors ligne" }),
    );
    // « Sorti » finished it; going back to Développement kept « Terminée ».
    await second.page.getByTestId("composition-tab-finished").click();
    await expect(second.page.getByTestId("composition-flat-finished")).toContainText("Nuit claire");
    await openComposition(second.page, "Nuit claire");
    await expect(stageHeading(second.page)).toHaveText("Développement · 2 sur 6");
    await expect(second.page.getByTestId("composition-stage")).toContainText(
      "Voix du refrain calée",
    );
  } finally {
    await second.context.close();
  }
});

test("the « ⋯ » menu: pause, resume, finish without moving the stage, undo", async ({ page }) => {
  await signInToCompositions(page);
  await quickAddComposition(page, "Lumière basse");
  await openComposition(page, "Lumière basse");
  await stageButton(page, "arrangement").click();

  await menuAction(page, "pause");
  await expect(undoToast(page)).toContainText(
    fill("musicPractice.composition.toast.paused", { title: "Lumière basse" }),
  );
  await expect(page.getByTestId("composition-status")).toHaveText(
    t("musicPractice.status.composition.paused"),
  );
  await menuAction(page, "resume");
  await expect(page.getByTestId("composition-status")).toHaveText(
    t("musicPractice.status.composition.in_progress"),
  );
  await menuAction(page, "finish");
  await expect(page.getByTestId("composition-status")).toContainText("Terminée le");
  await expect(stageButton(page, "arrangement")).toHaveAttribute("aria-current", "step");
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(page.getByTestId("composition-status")).toHaveText(
    t("musicPractice.status.composition.in_progress"),
  );

  await page.goto(COMPOSITIONS);
  await expect(page.getByTestId("composition-group-arrangement")).toContainText("Lumière basse");
  await page.getByTestId("composition-tab-paused").click();
  await expect(page.getByTestId("composition-empty-tab")).toHaveText(
    t("musicPractice.composition.emptyTab"),
  );
});

test("rows written before 022 read « Idée » and « Étape à choisir », both « En cours »", async ({
  page,
}) => {
  await signInToCompositions(page);
  await pushMusicPractice(page, {
    compositions: [
      legacyCompositionWire({ title: "Ancienne idée", status: "idea" }),
      legacyCompositionWire({ title: "Vieux morceau", status: "in_progress" }),
    ],
  });
  await reloadUntilVisible(page, page.getByTestId("composition-group-none"));
  await expect(page.getByTestId("composition-group-idea")).toContainText("Ancienne idée");
  await expect(page.getByTestId("composition-group-none")).toContainText("Vieux morceau");
  await expect(page.getByTestId("composition-group-none")).toContainText(
    t("musicPractice.stage.none"),
  );

  await openComposition(page, "Vieux morceau");
  await expect(page.getByTestId("composition-stage-hint")).toHaveText(
    t("musicPractice.stage.pickHint"),
  );
  await expect(page.getByTestId("composition-next-stage")).toHaveText(
    t("musicPractice.stage.startAtIdea"),
  );
  await expect(page.getByTestId("composition-status")).toHaveText(
    t("musicPractice.status.composition.in_progress"),
  );
});
