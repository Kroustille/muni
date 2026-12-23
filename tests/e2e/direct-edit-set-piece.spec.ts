import { expect, test, type Locator, type Page } from "@playwright/test";

import { djSetToWire, type DjSet } from "../../src/domain/dj-set";
import type { LearningPiece } from "../../src/domain/learning-piece";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import { pushMusicPractice } from "./composition-helpers";
import {
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  leaveField,
  openField,
  outboxIds,
  seedBareDjSet,
  seedBarePiece,
  seedBareTrack,
  seedFullDjSet,
  seedFullPiece,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 stage 5 (T2885, T2889): a DJ set and a piece being learned are changed where they are read,
 * offline too. « Annuler » gives the exact row back; what has no screen (lieu, notes, BPM) stays.
 */
test.describe.configure({ mode: "parallel" });

const read = (page: Page, field: string) =>
  page.locator(`[data-field="${field}"]`).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action").click();
const lines = (page: Page) => page.getByTestId("dj-set-setlist").getByRole("listitem");
const words = (page: Page) => lines(page).getByTestId("edit-read");
const track = (page: Page) => page.getByTestId("track-sheet");
const option = (page: Page, name: string) => track(page).getByRole("button", { name });

const values = <T extends { fieldsUpdatedAt: unknown }>({ fieldsUpdatedAt: _stamps, ...row }: T) =>
  row;
const storedSet = async (page: Page, id: string) =>
  values((await storedRow<DjSet>(page, "musicPracticeDjSets", id))!);
const storedPiece = async (page: Page, id: string) =>
  values((await storedRow<LearningPiece>(page, "musicPracticeLearningPieces", id))!);

async function open(page: Page, row: DjSet | LearningPiece): Promise<void> {
  const route = "setlist" in row ? "dj-sets" : "apprentissage/pieces";
  await page.goto(`/music-practice/${route}/${row.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(row.title);
}
async function openOffline(page: Page, row: DjSet | LearningPiece): Promise<void> {
  await open(page, row);
  await page.context().setOffline(true);
}
/** As a tracklist copied from a message. */
const paste = (target: Locator, text: string) =>
  target.evaluate((element, pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", pasted);
    element.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the day typed once the set is played is saved, and its title is changed", async ({
    page,
  }) => {
    await signInReady(page);
    const hidden = { venue: "La Java", notes: "Prévoir un câble.", bpmRange: "120-126" };
    const djSet = await seedBareDjSet(page, hidden);
    await openOffline(page, djSet);
    await expect(read(page, "playedOn")).toHaveCount(0);

    await page.getByTestId("dj-set-transition-performed").tap();
    await expect(toast(page)).toContainText(t("edit.saved.status"));
    const played = { ...values(djSet), status: "performed", performedAt: parisDateKey() };
    expect(await storedSet(page, djSet.id)).toEqual(played);

    const sheet = await openField(page, "playedOn");
    await sheet.getByTestId("date-sheet-other").tap();
    await sheet.getByTestId("date-sheet-input").fill(parisDateKey(-9));
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(toast(page)).toContainText(t("edit.saved.date"));
    expect(await storedSet(page, djSet.id)).toEqual({ ...played, performedAt: parisDateKey(-9) });
    const day = await read(page, "playedOn").innerText();
    await undo(page);
    await expect(read(page, "playedOn")).not.toHaveText(day);
    expect(await storedSet(page, djSet.id)).toEqual(played);

    await typeInField(page, "title", "Set du grand salon");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    expect(await storedSet(page, djSet.id)).toEqual({ ...played, title: "Set du grand salon" });
    await typeInField(page, "title", " ");
    await leaveField(page, "tap");
    await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));

    // « Annulé » takes the day away; both come back together.
    await page.getByTestId("dj-set-cancel").tap();
    await expect(read(page, "playedOn")).toHaveCount(0);
    await undo(page);
    await expect(read(page, "playedOn")).toBeVisible();
    // Kept without the network, after a reload.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Set du grand salon");
    expect(await storedSet(page, djSet.id)).toEqual({ ...played, title: "Set du grand salon" });
  });

  test("a setlist from nothing: Return goes on, several pasted lines make several", async ({
    page,
  }) => {
    await signInReady(page);
    const djSet = await seedBareDjSet(page);
    await openOffline(page, djSet);
    await page.getByTestId("edit-add-row").tap();
    await page.keyboard.type("Intro");
    await page.keyboard.press("Enter");
    await expect(input(page)).toHaveValue("");
    await page.keyboard.type("Nightcall");
    await page.keyboard.press("Enter");
    await expect(words(page)).toHaveText(["Intro", "Nightcall"]);
    await paste(input(page), "One More Time\n\nAerodynamic\nOutro\n");
    await expect(toast(page)).toContainText("3 lignes ajoutées");
    await expect(words(page)).toHaveText([
      "Intro",
      "Nightcall",
      "One More Time",
      "Aerodynamic",
      "Outro",
    ]);
    expect((await storedSet(page, djSet.id)).setlist.map(({ sortOrder }) => sortOrder)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    await undo(page);
    await expect(words(page)).toHaveText(["Intro", "Nightcall"]);
  });

  test("a line keeps its place and its track: typed, moved, emptied, removed, undone", async ({
    page,
  }) => {
    await signInReady(page);
    await seedBareTrack(page, "Nightcall");
    const { djSet, track: linked } = await seedFullDjSet(page);
    const [intro, second, outro] = djSet.setlist;
    await openOffline(page, djSet);
    await expect(page.getByTestId("linked-track")).toHaveAttribute("href", `/items/${linked.id}`);
    const setlist = async () => (await storedSet(page, djSet.id)).setlist;

    await words(page).nth(1).tap();
    await input(page).fill("One More Time (live)");
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("musicPractice.setlist.saved"));
    expect(await setlist()).toEqual([intro, { ...second, text: "One More Time (live)" }, outro]);
    await undo(page);
    await expect.poll(setlist).toEqual(djSet.setlist);

    // Emptied, then removed by its button: the same list, and all of it back.
    const without = [intro, { ...outro, sortOrder: 1 }];
    await words(page).nth(1).tap();
    await input(page).fill("");
    await leaveField(page, "escape");
    await expect(toast(page)).toContainText(t("musicPractice.setlist.removed"));
    expect(await setlist()).toEqual(without);
    await undo(page);
    await expect(words(page)).toHaveCount(3);
    await words(page).nth(1).tap();
    await page.getByTestId("edit-remove").tap();
    await expect(words(page)).toHaveText(["Intro", "Outro"]);
    await expect(toast(page)).toContainText(t("musicPractice.setlist.removed"));
    expect(await setlist()).toEqual(without);
    await undo(page);
    await expect.poll(setlist).toEqual(djSet.setlist);

    // The arrows move a line back too: no toast.
    await expect(toast(page)).toHaveCount(0);
    const down = page.getByRole("button", {
      name: t("musicPractice.setlist.moveDown").replace("{line}", second!.text),
    });
    await down.tap();
    await expect(words(page)).toHaveText(["Intro", "Outro", second!.text]);
    await expect(down).toBeDisabled();
    expect(await setlist()).toEqual([
      intro,
      { ...outro, sortOrder: 1 },
      { ...second, sortOrder: 2 },
    ]);
    await expect(toast(page)).toHaveCount(0);

    // Words typed, then its track: both are kept.
    await words(page).first().tap();
    await page.keyboard.type(" douce");
    await page.getByTestId("dj-set-line-track-add").tap();
    await option(page, "Nightcall").tap();
    await expect(track(page)).toHaveCount(0);
    await expect(toast(page)).toContainText(t("musicPractice.track.added"));
    await expect(words(page).first()).toHaveText("Intro douce");
    await expect(lines(page).first().getByTestId("linked-track")).toContainText("Nightcall");
    await undo(page);
    await expect(page.getByTestId("linked-track")).toHaveCount(1);
    await expect(words(page).first()).toHaveText("Intro douce");

    // The track goes, its line stays.
    await openField(page, "lineTrack:2");
    await page.getByTestId("track-sheet-picker-clear").tap();
    await expect(toast(page)).toContainText(t("musicPractice.track.removed"));
    await expect(words(page)).toHaveCount(3);
    expect((await setlist())[2]).toEqual({ sortOrder: 2, text: second!.text });
  });

  test("a piece: its title, its status, its track, and « Fait »", async ({ page }) => {
    await signInReady(page);
    const other = await seedBareTrack(page, "Nightcall");
    const { piece } = await seedFullPiece(page);
    await openOffline(page, piece);
    const stored = () => storedPiece(page, piece.id);

    // Closed without a choice, then its own words again: nothing is written.
    await openField(page, "track");
    await track(page).getByTestId("track-link-search").fill("Night");
    await track(page)
      .getByRole("button", { name: t("action.close") })
      .tap();
    await expect(track(page)).toHaveCount(0);
    await openField(page, "title");
    await leaveField(page, "enter");
    await expect(input(page)).toHaveCount(0);
    expect(await outboxIds(page, "musicPracticeLearningPieceOutbox")).toEqual([]);

    await openField(page, "track");
    await option(page, "Nightcall").tap();
    await expect(toast(page)).toContainText(t("musicPractice.track.saved"));
    expect(await stored()).toEqual({ ...values(piece), linkedTrackId: other.id });
    await openField(page, "track");
    await page.getByTestId("track-sheet-picker-clear").tap();
    await expect(toast(page)).toContainText(t("musicPractice.track.removed"));
    await expect(page.locator("[data-add=track]")).toBeVisible();
    await undo(page);
    await expect(page.getByTestId("linked-track")).toContainText("Nightcall");

    await page.getByTestId("learning-piece-status").selectOption("comfortable");
    await expect(toast(page)).toContainText(t("edit.saved.status"));
    await undo(page);
    await expect(page.getByTestId("learning-piece-status")).toHaveValue("learning");

    // « Fait » touched with the title open: both are saved.
    await typeInField(page, "title", "Julia");
    await page.getByTestId("learning-piece-practice-log").tap();
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    await expect.poll(stored).toEqual({
      ...values(piece),
      title: "Julia",
      linkedTrackId: other.id,
      lastPracticedAt: parisDateKey(),
    });
  });

  test("deleted here or on another device: « Annuler », « Restaurer », and the words stay", async ({
    page,
  }) => {
    await signInReady(page);
    const djSet = await seedBareDjSet(page);
    await open(page, djSet);
    await page.getByTestId("dj-set-delete").tap();
    await expect(page.getByTestId("set-piece-gone")).toBeVisible();
    await undo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(djSet.title);

    await typeInField(page, "title", "Set du grand salon");
    const deletedAt = new Date().toISOString();
    const stamp = `${Date.now() + 1_000}-0-e2e00000-0000-4000-8000-000000000028`;
    await pushMusicPractice(page, {
      djSets: [djSetToWire({ ...djSet, deletedAt, fieldsUpdatedAt: { deletedAt: stamp } })],
    });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect
      .poll(async () => (await storedSet(page, djSet.id)).deletedAt, { timeout: 15_000 })
      .not.toBeNull();
    await expect(input(page)).toHaveValue("Set du grand salon");
    await leaveField(page, "enter");
    await page.getByTestId("edit-gone-restore").tap();
    await expect(read(page, "title")).toHaveText("Set du grand salon");
    await expect
      .poll(() => storedSet(page, djSet.id))
      .toMatchObject({ title: "Set du grand salon", deletedAt: null });
  });

  test("axe in light and dark, 44 px targets, and every text whole on small screens", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const long = "Anticonstitutionnellement, la version longue de Châteauneuf-du-Pape";
    const { djSet, track: linked } = await seedFullDjSet(page, { title: long });
    const full = {
      ...djSet,
      setlist: djSet.setlist.map((line) => ({ ...line, text: `${line.text} ${long}` })),
    };
    await seedBareDjSet(page, full);
    const piece = await seedBarePiece(page, { title: long, linkedTrackId: linked.id });

    const check = async (where: string, { sheet = false } = {}) => {
      for (const [width, percent] of [
        [320, 200],
        [390, 200],
        [320, 100],
        [390, 100],
      ] as const) {
        await setScreen(page, width, percent);
        await expectWhole(page, `${where}, ${width} px, ${percent} %`);
        if (!sheet) await expectApart(page, `${where}, ${width} px, ${percent} %`);
      }
      await expectNoSeriousA11yViolations(page);
      await expectTargets(page);
    };
    await open(page, full);
    await check("set");
    await words(page).first().tap();
    await expect(page.getByTestId("dj-set-line-track-add")).toBeVisible();
    await check("line open");
    await page.getByTestId("dj-set-line-track-add").tap();
    await expect(option(page, "One More Time")).toBeVisible();
    await check("track sheet", { sheet: true });
    await open(page, piece);
    await check("piece");
    await open(page, await seedBarePiece(page));
    await check("bare piece");
  });
});

test.describe("with the keyboard alone", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test("each field of a set is found, changed and left; an arrow follows its line", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const { djSet } = await seedFullDjSet(page);
    await open(page, djSet);
    const giveBack = async () => {
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect.poll(() => storedSet(page, djSet.id)).toEqual(values(djSet));
      await expect(toast(page)).toHaveCount(0);
    };

    await tabTo(page, button("title"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(", encore");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("title"));
    await expect(toast(page)).toBeVisible();
    await giveBack();

    await tabTo(page, button("playedOn"));
    await page.keyboard.press("Enter");
    await tabTo(page, "[data-testid=date-sheet-yesterday]");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("playedOn"));
    await expect(toast(page)).toBeVisible();
    await giveBack();

    await tabTo(page, button("setlist:0"));
    await page.keyboard.press("Enter");
    await page.keyboard.type(" douce");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("setlist:0"));
    await expect(toast(page)).toBeVisible();
    await giveBack();

    await tabTo(page, button("setlist:0"));
    await page.keyboard.press("Enter");
    await tabTo(page, "[data-testid=dj-set-line-track-add]");
    await page.keyboard.press("Enter");
    await tabTo(page, "[data-testid^=track-link-option-]");
    await page.keyboard.press("Enter");
    await expect(track(page)).toHaveCount(0);
    await expectFocusOn(page, button("setlist:0"));
    await giveBack();

    await tabTo(page, button("setlist:2"));
    await page.keyboard.press("Enter");
    await tabTo(page, "[data-testid=edit-remove]");
    await page.keyboard.press("Enter");
    await expect(words(page)).toHaveCount(2);
    await expectFocusOn(page, "[data-testid=edit-add-row]");
    await giveBack();

    await tabTo(page, '[data-move="down:0"]');
    await page.keyboard.press("Enter");
    await expect(words(page).nth(1)).toHaveText("Intro");
    await expectFocusOn(page, '[data-move="down:1"]');
    await page.keyboard.press("Enter");
    await expect(words(page).nth(2)).toHaveText("Intro");
    await expectFocusOn(page, '[data-move="up:2"]');
  });
});
