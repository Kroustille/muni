import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import {
  compositionTrackingDefaults,
  type MusicComposition,
} from "../../src/domain/music-composition";
import {
  compositionSessionToWire,
  type CompositionSession,
} from "../../src/domain/music-practice/composition-session";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { PHONE, signInReady } from "./code-projects-helpers";
import { fill, parisDay, parisInstant, pushMusicPractice, t } from "./composition-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldNames,
  killAndReopen,
  leaveField,
  openField,
  outboxIds,
  sendToBackground,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { seedLocal } from "./today-helpers";

/**
 * 028 stage 5 (T2888, FR-042): a composition's session keeps its sheet, without « Enregistrer ».
 * Each field is saved when it changes, « Début » and « Durée » together, and one « Annuler » puts
 * back all that an opening changed.
 */
test.use(PHONE);

const SHEET = "[data-testid=session-edit-sheet]";
/** What scrolls: a chip under the foot of the sheet isn't touched through it. */
const BODY = `${SHEET} > .overflow-y-auto`;
const sheet = (page: Page) => page.getByTestId("session-edit-sheet");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action").tap();
const timing = (page: Page) => page.getByTestId("session-timing-status");
const input = (page: Page) => page.getByTestId("edit-input");
const read = (page: Page, field: string) =>
  sheet(page).locator(`[data-field="${field}"]`).getByTestId("edit-read");
const row = (page: Page, { id }: { id: string }) => page.getByTestId(`composition-session-${id}`);
const close = async (page: Page) => {
  await sheet(page)
    .getByRole("button", { name: t("action.close") })
    .tap();
  await expect(sheet(page)).toHaveCount(0);
};

const DAY = parisDay(-6);
const STARTED = parisInstant(DAY, "19:05");

const nothing = {
  startedAt: null,
  endedAt: null,
  durationMinutes: null,
  objective: null,
  objectiveReached: null,
  stage: null,
  approach: null,
  note: null,
  deletedAt: null,
  fieldsUpdatedAt: {},
} as const;

/** « Nuit claire », with a session timed on `DAY` and one noted the day before it, without anything. */
async function seed(page: Page, more: Partial<CompositionSession> = {}) {
  const composition: MusicComposition = {
    id: randomUUID(),
    title: "Nuit claire",
    status: "in_progress",
    startedAt: parisDay(-20),
    finishedAt: null,
    lastWorkedAt: DAY,
    genreStyle: null,
    tempoBpm: null,
    mood: null,
    notes: null,
    externalUrl: null,
    sessionNotes: [],
    linkedTrackIds: null,
    deletedAt: null,
    ...compositionTrackingDefaults(),
    stage: "arrangement",
    fieldsUpdatedAt: {},
  };
  const timed: CompositionSession = {
    ...nothing,
    id: randomUUID(),
    compositionId: composition.id,
    date: DAY,
    startedAt: STARTED.toISOString(),
    endedAt: new Date(STARTED.getTime() + 85 * 60_000).toISOString(),
    durationMinutes: 85,
    objective: "Finir le break",
    objectiveReached: true,
    stage: "arrangement",
    note: "Le break respire mieux sans la nappe",
    ...more,
  };
  const bare: CompositionSession = {
    ...nothing,
    id: randomUUID(),
    compositionId: composition.id,
    date: parisDay(-7),
  };
  await seedLocal(page, {
    musicPracticeCompositions: [composition],
    musicPracticeCompositionSessions: [timed, bare],
  });
  return { composition, timed, bare };
}

async function open(page: Page, { id }: MusicComposition, session: CompositionSession) {
  await page.goto(`/music-practice/compositions/${id}`);
  await row(page, session).tap();
  await expect(sheet(page)).toBeVisible();
}

const stored = async (page: Page, { id }: { id: string }) => {
  const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<CompositionSession>(
    page,
    "musicPracticeCompositionSessions",
    id,
  ))!;
  return values;
};
const values = ({ fieldsUpdatedAt: _stamps, ...rest }: CompositionSession) => rest;
const OUTBOX = "musicPracticeCompositionSessionOutbox";

test("each field is saved when it changes, offline, and one « Annuler » puts all back", async ({
  page,
}) => {
  await signInReady(page);
  const { composition, timed } = await seed(page);
  await open(page, composition, timed);
  await page.context().setOffline(true);
  await expect(sheet(page).getByRole("button", { name: t("action.save") })).toHaveCount(0);

  await sheet(page).getByTestId("session-stage-mixing").tap();
  await expect.poll(async () => (await stored(page, timed)).stage).toBe("mixing");
  await sheet(page).getByTestId("session-reached-no").tap();
  await expect.poll(async () => (await stored(page, timed)).objectiveReached).toBe(false);

  // Hours then minutes: one pair, written once left.
  await sheet(page).getByTestId("session-duration-minutes").fill("10");
  expect((await stored(page, timed)).durationMinutes).toBe(85);
  await sheet(page).getByTestId("session-duration-minutes").press("Enter");
  await expect.poll(async () => (await stored(page, timed)).durationMinutes).toBe(70);

  await typeInField(page, "note", "La basse tient seule");
  // Échap ends the typing, then closes the sheet.
  await page.keyboard.press("Escape");
  await expect(input(page)).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
  await expect.poll(async () => (await stored(page, timed)).note).toBe("La basse tient seule");
  await expect(toast(page)).toHaveCount(0);

  // An objective taken away takes its answer with it; « Fermer » saves the words being typed.
  await typeInField(page, "objective", "");
  await close(page);
  await expect(toast(page)).toContainText(t("musicPractice.session.edited"));
  expect(await stored(page, timed)).toEqual({
    ...values(timed),
    stage: "mixing",
    objective: null,
    objectiveReached: null,
    durationMinutes: 70,
    note: "La basse tient seule",
  });
  await expect(row(page, timed)).toContainText("1 h 10 · Mixage");
  await expect(page.getByTestId("composition-sessions-summary")).toContainText("1 h 10");
  await undo(page);
  await expect(row(page, timed)).toContainText("Finir le break — atteint");
  await expect(row(page, timed)).toContainText("1 h 25 · Arrangement");
  expect(await stored(page, timed)).toEqual(values(timed));

  // Opened, touched and left as it was: nothing to say.
  await row(page, timed).tap();
  await openField(page, "note");
  await leaveField(page, "ok");
  await close(page);
  await expect(toast(page)).toHaveCount(0);

  await row(page, timed).tap();
  await page.getByTestId("session-edit-delete").tap();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast(page)).toContainText(t("musicPractice.session.deleted"));
  await expect(row(page, timed)).toHaveCount(0);
  await undo(page);
  await expect(row(page, timed)).toBeVisible();
});

test("the start and the duration are whole or not written, and the sheet says what stays", async ({
  page,
}) => {
  await signInReady(page);
  const { composition, timed, bare } = await seed(page);
  await open(page, composition, timed);
  const kept = fill("musicPractice.session.timing.kept", { timing: "" }).slice(0, -2);
  const start = sheet(page).getByTestId("session-started-at");
  const minutes = sheet(page).getByTestId("session-duration-minutes");
  const at = (await start.inputValue()).slice(10);

  await start.fill("");
  await minutes.focus();
  await expect(timing(page)).toContainText(t("musicPractice.session.timing.startMissing"));
  await expect(timing(page)).toContainText(kept);
  await expect(timing(page)).toContainText("1 h 25");
  // Its other half is no better alone.
  await minutes.fill("30");
  await start.focus();
  await expect(timing(page)).toContainText(t("musicPractice.session.timing.startMissing"));
  await start.fill(`${parisDay(-1)}${at}`);
  await minutes.focus();
  await expect(timing(page)).toContainText("choisis un début avant");
  expect(await outboxIds(page, OUTBOX)).toEqual([]);
  expect(await stored(page, timed)).toEqual(values(timed));

  // Both right: written together, whole.
  await start.fill(`${parisDay(-8)}${at}`);
  await minutes.focus();
  await expect(timing(page)).toBeEmpty();
  expect(await stored(page, timed)).toMatchObject({ date: parisDay(-8), durationMinutes: 90 });
  await sheet(page).getByTestId("session-duration-hours").fill("");
  await minutes.fill("");
  await close(page);
  expect((await stored(page, timed)).durationMinutes).toBe(90);
  await undo(page);
  await expect(row(page, timed)).toContainText("1 h 25");
  expect(await stored(page, timed)).toEqual(values(timed));

  // « Dernière séance » follows the day, and comes back with it.
  await row(page, bare).tap();
  await sheet(page).getByTestId("session-day").fill(parisDay());
  await close(page);
  await expect(page.getByTestId("composition-status")).toContainText("dernière séance aujourd'hui");
  await undo(page);
  await expect(page.getByTestId("composition-status")).not.toContainText("aujourd'hui");
  expect(
    await storedRow<MusicComposition>(page, "musicPracticeCompositions", composition.id),
  ).toMatchObject({ lastWorkedAt: DAY, startedAt: composition.startedAt });
});

test("a bare session offers what is empty; one still running has no duration", async ({ page }) => {
  await signInReady(page);
  const { composition, timed, bare } = await seed(page, {
    endedAt: null,
    durationMinutes: null,
    note: null,
  });
  await open(page, composition, bare);
  expect(await fieldNames(page)).toMatchObject({ adds: expect.arrayContaining(["note"]) });
  await openField(page, "note");
  await page.keyboard.press("Escape");
  await expectFocusOn(page, `${SHEET} ${add("note")}`);
  await openField(page, "objective");
  await expect(sheet(page).getByTestId("session-reached-yes")).toHaveCount(0);
  await page.keyboard.type("Trouver la basse");
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByTestId("session-reached-yes")).toBeVisible();
  await close(page);
  await expect(row(page, bare)).toContainText("Trouver la basse");

  await row(page, timed).tap();
  await expect(sheet(page).getByTestId("session-started-at")).toBeVisible();
  await expect(sheet(page).getByTestId("session-duration-minutes")).toHaveCount(0);
  await typeInField(page, "note", "La nappe s'en va");
  await close(page);
  expect(await stored(page, timed)).toEqual({ ...values(timed), note: "La nappe s'en va" });
  await expect(page.getByTestId("composition-running")).toBeVisible();
});

test("no way out of the note loses a word: background, a kill, too long, deleted elsewhere", async ({
  page: first,
}) => {
  test.slow();
  let page = first;
  await signInReady(page);
  const { composition, timed } = await seed(page);
  await open(page, composition, timed);
  await typeInField(page, "note", "Écrit avant de changer d'app");
  await sendToBackground(page);
  await expect
    .poll(async () => (await stored(page, timed)).note)
    .toBe("Écrit avant de changer d'app");

  // Too long: the sheet stays with its words, and says why.
  const long = "la ".repeat(700);
  await input(page).fill(long);
  await sheet(page)
    .getByRole("button", { name: t("action.close") })
    .tap();
  await expect(page.getByTestId("edit-message")).toHaveText(t("musicPractice.session.noteTooLong"));
  await expect(input(page)).toHaveValue(long);
  page = await killAndReopen(page);
  await row(page, timed).tap();
  await expect(sheet(page).getByTestId("edit-found")).toBeVisible();
  await sheet(page).getByTestId("edit-found-resume").tap();
  await expect(input(page)).toHaveValue(long);
  await input(page).fill("La bonne longueur");
  await page.waitForTimeout(1_100);

  // Killed while typing: saved by the next launch.
  page = await killAndReopen(page);
  await expect(row(page, timed)).toContainText("La bonne longueur");

  await row(page, timed).tap();
  await typeInField(page, "note", "Des mots à garder");
  await pushMusicPractice(page, {
    compositions: [],
    compositionSessions: [
      {
        ...compositionSessionToWire({ ...timed, deletedAt: new Date().toISOString() }),
        fields_updated_at: { deleted_at: `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028` },
      },
    ],
  });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => (await stored(page, timed)).deletedAt).not.toBeNull();
  await expect(input(page)).toHaveValue("Des mots à garder");
  await leaveField(page, "ok");
  await page.getByTestId("edit-gone-restore").tap();
  await expect.poll(async () => (await stored(page, timed)).note).toBe("Des mots à garder");
});

test("the keyboard never hides the line being typed", async ({ page }) => {
  await signInReady(page);
  const note = "Reprendre la montée, plus lente. ".repeat(24).trim();
  const { composition, timed } = await seed(page, { note });
  await open(page, composition, timed);
  await openField(page, "note");
  await page.keyboard.press("ControlOrMeta+End");
  // Both, as `visual-viewport.ts` sets them: the sheet gets shorter too, and follows the cursor.
  await page.evaluate(() => {
    const { style } = document.documentElement;
    style.setProperty("--keyboard-inset", "340px");
    style.setProperty("--vv-height", `${innerHeight - 340}px`);
  });
  /** The foot of the words, against the foot of what the sheet shows. */
  const hidden = () =>
    page.evaluate(() => {
      const words = document.querySelector("[data-field=note] textarea")!.getBoundingClientRect();
      let box = document.querySelector("[data-field=note]")!.parentElement!;
      while (getComputedStyle(box).overflowY !== "auto") box = box.parentElement!;
      const { top, bottom } = box.getBoundingClientRect();
      return {
        below: words.bottom - bottom > 1,
        foot: bottom <= innerHeight - 340,
        room: bottom - top > 80,
      };
    });
  await expect.poll(hidden).toEqual({ below: false, foot: true, room: true });
  await page.keyboard.type(" Puis la basse. ".repeat(12));
  await expect.poll(hidden).toEqual({ below: false, foot: true, room: true });
  await page.keyboard.press("Escape");
  await expect(input(page)).toHaveCount(0);
});

test("axe in light and dark, 44 px targets, and nothing cut in large text", async ({ page }) => {
  test.slow();
  await signInReady(page);
  const { composition, timed, bare } = await seed(page, {
    approach: "loop_eight_bars",
    objective: "Réorchestrer anticonstitutionnellement",
  });
  await open(page, composition, bare);
  await expectNoSeriousA11yViolations(page, { include: SHEET });
  await close(page);
  await row(page, timed).tap();
  await openField(page, "note");
  await expectNoSeriousA11yViolations(page, { include: SHEET });
  await expectTargets(page, SHEET);
  await expectApart(page, "the note open", BODY);
  await leaveField(page, "ok");
  await sheet(page).getByTestId("session-started-at").fill("");
  await sheet(page).getByTestId("session-duration-hours").focus();
  await expect(timing(page)).toContainText(t("musicPractice.session.timing.startMissing"));
  await expectNoSeriousA11yViolations(page, { include: SHEET });
  for (const [width, percent] of [
    [320, 100],
    [390, 200],
    [320, 200],
  ] as const) {
    await setScreen(page, width, percent);
    await expectWhole(page, `${width} px, ${percent} %`, SHEET);
    await expectApart(page, `${width} px, ${percent} %`, BODY);
  }
  await openField(page, "note");
  await expectWhole(page, "the note open, in large text", SHEET);
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("the sheet is opened, changed, closed and undone", async ({ page }) => {
    await signInReady(page);
    const { composition, timed } = await seed(page);
    await page.goto(`/music-practice/compositions/${composition.id}`);
    const inHistory = `[data-testid=composition-session-${timed.id}]`;
    await tabTo(page, inHistory);
    await page.keyboard.press("Enter");
    await tabTo(page, button("objective"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(", encore");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("objective"));
    await tabTo(page, "[data-testid=session-stage-mixing]");
    await page.keyboard.press("Space");
    await tabTo(page, button("note"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(" Encore !");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("note"));
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expectFocusOn(page, inHistory);
    await expect(toast(page)).toBeVisible();
    expect(await stored(page, timed)).toEqual({
      ...values(timed),
      objective: "Finir le break, encore",
      stage: "mixing",
      note: `${timed.note} Encore !`,
    });
    await tabTo(page, "[data-testid=undo-toast-action]");
    await page.keyboard.press("Enter");
    await expect.poll(() => stored(page, timed)).toEqual(values(timed));
  });
});
