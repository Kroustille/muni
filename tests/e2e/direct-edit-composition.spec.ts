import { expect, test, type Page } from "@playwright/test";

import type { MusicComposition } from "../../src/domain/music-composition";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import { fill, menuAction, stageButton } from "./composition-helpers";
import {
  add,
  button,
  changeButton,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldNames,
  leaveField,
  openField,
  outboxIds,
  seedBareComposition,
  seedBareTrack,
  seedFullComposition,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 stage 5 (T2888): a composition is changed where it is read, offline, each « Annuler » giving
 * the exact value back. « Terminée » and « Sorti » celebrate once « Annuler » is gone, never when
 * undone. The rules (stamps, activity) are in `tests/unit/music-practice/composition-edits.test.ts`.
 */

const read = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"]`).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
/** What a field says; one left open says it alone. */
const message = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"]`).getByTestId("edit-message");
const celebration = (page: Page) => page.getByTestId("celebration-toast");
const status = (page: Page) => page.getByTestId("composition-status");
const stored = async (page: Page, id: string) => {
  const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<MusicComposition>(
    page,
    "musicPracticeCompositions",
    id,
  ))!;
  return values;
};

async function open(page: Page, { id, title }: MusicComposition): Promise<void> {
  await page.goto(`/music-practice/compositions/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("what is typed: changed, refused, emptied and undone, offline", async ({ page }) => {
    await signInReady(page);
    const { composition } = await seedFullComposition(page);
    const { id } = composition;
    await open(page, composition);
    const before = await stored(page, id);
    await page.context().setOffline(true);
    await expect(page.getByTestId("edit-hint")).toContainText(t("edit.hint.touch"));
    await expect(page.getByRole("button", { name: t("action.edit"), exact: true })).toHaveCount(0);

    await typeInField(page, "title", "Aube");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect(await stored(page, id)).toEqual({ ...before, title: "Aube" });
    await undo(page).tap();
    await expect(read(page, "title")).toHaveText(composition.title);
    expect(await stored(page, id)).toEqual(before);

    // Never empty, never cut.
    await typeInField(page, "title", " ");
    await leaveField(page, "enter");
    await expect(message(page, "title")).toHaveText(t("edit.titleBack"));
    await typeInField(page, "nextObjective", "é".repeat(201));
    await leaveField(page, "enter");
    await expect(message(page, "nextObjective")).toHaveText(
      t("musicPractice.composition.edit.tooLong"),
    );
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "enter");
    await expect(input(page)).toHaveCount(0);

    await typeInField(page, "tempoBpm", "401");
    await leaveField(page, "enter");
    await expect(message(page, "tempoBpm")).toHaveText(
      fill("musicPractice.composition.edit.tempoInvalid", { min: 20, max: 400 }),
    );
    await expect(read(page, "tempoBpm")).toHaveText("92\u00a0BPM");
    await typeInField(page, "externalUrl", "example");
    await leaveField(page, "enter");
    await expect(message(page, "externalUrl")).toHaveText(t("edit.link.invalid"));
    await page.getByTestId("edit-revert").tap();
    await leaveField(page, "enter");
    expect(await stored(page, id)).toEqual(before);
    await expect(toast(page)).toHaveCount(0);

    await typeInField(page, "notes", "");
    await leaveField(page, "ok");
    await expect(toast(page)).toContainText(t("musicPractice.composition.edit.removed.notes"));
    await expect(page.locator(add("notes"))).toBeVisible();
    await undo(page).tap();
    await expect(read(page, "notes")).toHaveText(composition.notes!);

    // Kept without the network, after a reload.
    await typeInField(page, "mood", "lumineuse");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.mood"));
    await page.reload();
    await expect(read(page, "mood")).toHaveText("lumineuse");
    expect(await stored(page, id)).toEqual({ ...before, mood: "lumineuse" });
  });

  test("a bare one: « + » left empty writes nothing; a running session stays in its place", async ({
    page,
  }) => {
    await signInReady(page);
    const composition = await seedBareComposition(page);
    await open(page, composition);
    await page.context().setOffline(true);
    expect(await fieldNames(page)).toEqual({
      fields: ["title", "stage", "checklist"],
      adds: ["nextObjective", "notes", "externalUrl", "genreStyle"],
    });
    for (const field of ["notes", "tempoBpm", "externalUrl"]) {
      await openField(page, field);
      await leaveField(page, "escape");
      await expect(page.locator(add(field))).toBeVisible();
    }
    await openField(page, "linkedTrackIds");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(toast(page)).toHaveCount(0);
    expect(await outboxIds(page, "musicPracticeCompositionOutbox")).toEqual([]);

    await page.getByTestId("composition-session-start").tap();
    await page.getByTestId("session-start-submit").tap();
    const running = page.getByTestId("composition-running");
    await expect(running).toBeVisible();
    const place = () =>
      running.evaluate((card) => {
        const { top, height } = card.getBoundingClientRect();
        return [Math.round(top + window.scrollY), Math.round(height)];
      });
    const before = await place();
    await typeInField(page, "nextObjective", "caler la basse");
    expect(await place()).toEqual(before);
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(
      t("musicPractice.composition.edit.added.nextObjective"),
    );
    expect(await place()).toEqual(before);
    expect((await stored(page, composition.id)).nextObjective).toBe("caler la basse");
  });

  test("« Terminée » and « Sorti »: nothing once undone, one word once « Annuler » is gone", async ({
    page,
  }) => {
    await signInReady(page);
    const composition = await seedBareComposition(page, { stage: "mastering" });
    const { id, title } = composition;
    await open(page, composition);
    const before = await stored(page, id);

    await menuAction(page, "finish");
    await expect(toast(page)).toBeVisible();
    await undo(page).tap();
    await expect(status(page)).toHaveText(t("musicPractice.status.composition.in_progress"));
    await stageButton(page, "released").tap();
    await page.getByTestId("release-sheet-yesterday").tap();
    await expect(toast(page)).toContainText(
      fill("musicPractice.stage.changed", { stage: t("musicPractice.stage.released") }),
    );
    expect(await stored(page, id)).toEqual({
      ...before,
      stage: "released",
      releasedOn: parisDateKey(-1),
      status: "finished",
      finishedAt: parisDateKey(-1),
    });
    await undo(page).tap();
    await expect(toast(page)).toHaveCount(0);
    expect(await stored(page, id)).toEqual(before);
    // Longer than a celebration waits.
    await page.waitForTimeout(1_000);
    await expect(celebration(page)).toHaveCount(0);

    await menuAction(page, "finish");
    await expect(toast(page)).toBeVisible();
    await expect(celebration(page)).toHaveCount(0);
    await expect(celebration(page)).toContainText(
      fill("celebration.compositionFinished", { title }),
      { timeout: 10_000 },
    );
    await expect(toast(page)).toHaveCount(0);
  });

  test("« Pistes liées »: one toast for the sheet, and each opens its page", async ({ page }) => {
    await signInReady(page);
    const other = await seedBareTrack(page, "Midnight City");
    const { composition, track } = await seedFullComposition(page);
    const { id } = composition;
    await open(page, composition);
    const sheet = await openField(page, "linkedTrackIds");
    await sheet.getByRole("searchbox").fill("midnight");
    await sheet.getByTestId(`composition-track-${other.id}`).tap();
    await expect(sheet.getByTestId("composition-track-selected")).toHaveCount(2);
    await sheet.getByTestId("composition-track-selected").first().tap();
    await expect(sheet.getByTestId("composition-track-selected")).toHaveCount(1);
    expect((await stored(page, id)).linkedTrackIds).toEqual([other.id]);
    await expect(toast(page)).toHaveCount(0);
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(toast(page)).toContainText(t("musicPractice.composition.edit.saved.tracks"));
    await undo(page).tap();
    await expect(page.getByTestId("composition-tracks")).toContainText(track.title);
    expect((await stored(page, id)).linkedTrackIds).toEqual([track.id]);
    await page.getByTestId("composition-tracks").getByRole("link").tap();
    await expect(page).toHaveURL(new RegExp(`/items/${track.id}$`, "u"));
  });

  test("axe in light and dark, 44 px targets, nothing cut at 320 px and 200 % text", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const bare = await seedBareComposition(page);
    const { composition } = await seedFullComposition(page, {
      title: "Anticonstitutionnellement, une nappe pour Châteauneuf-du-Pape",
      externalUrl: `https://example.org/${"maquette-".repeat(12)}`,
    });
    for (const [where, one] of [
      ["bare", bare],
      ["full", composition],
    ] as const) {
      await open(page, one);
      await expectNoSeriousA11yViolations(page);
      await expectTargets(page, "main");
      await expectApart(page, where);
      for (const percent of [100, 200]) {
        await setScreen(page, 320, percent);
        await expectWhole(page, `${where}, ${percent} %`);
        await expectApart(page, `${where}, ${percent} %`);
      }
      await page.setViewportSize(PHONE.viewport);
    }
    // Large text still: a text open, then each sheet.
    await setScreen(page, 320, 200);
    await openField(page, "notes");
    await expectWhole(page, "notes open");
    await leaveField(page, "ok");
    for (const field of ["finishedAt", "linkedTrackIds"]) {
      const sheet = await openField(page, field);
      await expectWhole(page, field);
      await expectNoSeriousA11yViolations(page);
      await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("each field is found, changed, left and undone", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { composition, track } = await seedFullComposition(page);
    const { id } = composition;
    await open(page, composition);
    const before = await stored(page, id);
    const change = (field: string, keys: () => Promise<void>) =>
      test.step(field, async () => {
        await tabTo(page, button(field));
        await page.keyboard.press("Enter");
        await keys();
        await expectFocusOn(page, button(field));
        await expect(toast(page)).toBeVisible();
        expect(await stored(page, id)).not.toEqual(before);
        await tabTo(page, "[data-testid=undo-toast-action]");
        await page.keyboard.press("Enter");
        await expect(toast(page)).toHaveCount(0);
        expect(await stored(page, id)).toEqual(before);
      });
    // A number is selected as it opens: « 120 » takes its place.
    for (const field of ["title", "nextObjective", "notes", "externalUrl", "tempoBpm", "mood"]) {
      await change(field, async () => {
        await expect(input(page)).toBeFocused();
        await page.keyboard.type("120");
        await page.keyboard.press("Escape");
      });
    }
    await change("finishedAt", async () => {
      await tabTo(page, "[data-testid=composition-finished-sheet-yesterday]");
      await page.keyboard.press("Enter");
    });

    // Emptied: its « + » takes the focus.
    await tabTo(page, changeButton("linkedTrackIds"));
    await page.keyboard.press("Enter");
    await tabTo(page, `[data-testid=composition-track-${track.id}]`);
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("composition-track-selected")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expectFocusOn(page, add("linkedTrackIds"));
    await expect(toast(page)).toContainText(t("musicPractice.composition.edit.removed.tracks_one"));
  });
});
