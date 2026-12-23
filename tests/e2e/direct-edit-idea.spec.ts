import { expect, test, type Page } from "@playwright/test";

import { ITEM_TEXT_MAX_LENGTH } from "../../src/domain/item-limits";
import { itemToWire, type Item } from "../../src/domain/item";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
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
  fieldBox,
  leaveField,
  openField,
  outboxIds,
  seedFullIdea,
  seedIdea,
  seedProject,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { locators } from "./list-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 stage 3 (T2875): an idea is changed where it is read. Its text is the page, its title follows
 * the first line, and it is never empty. Its state, its project and its day keep their gestures.
 */

const BANC = "Repeindre le banc du jardin\nen bleu, comme chez mamie";

const input = (page: Page) => page.getByTestId("edit-input");
const text = (page: Page) => page.getByTestId("idea-text");
const state = (page: Page) => page.getByTestId("idea-state");
const back = (page: Page) => page.getByTestId("detail-back");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;

async function openIdea(page: Page, idea: Item): Promise<void> {
  await page.goto(`/items/${idea.id}`);
  await expect(text(page)).toHaveText(idea.notes!);
}

/** « Annuler », while it is there, then nothing left of the toast. */
async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(toast(page)).toHaveCount(0);
}

/** Another device writes it; this one receives it with its next sync. */
async function writeElsewhere(page: Page, idea: Item, change: Partial<Item>): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const response = await page.request.post("/api/sync/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      items: [{ ...itemToWire({ ...idea, ...change }), fields_updated_at: { deleted_at: stamp } }],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("offline: one tap, the cursor in the word, nothing moves; changed, then undone", async ({
    page,
  }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    await openIdea(page, idea);
    await page.context().setOffline(true);
    const read = fieldBox(page, "text").getByTestId("edit-read");
    const tops = () =>
      page.evaluate(() =>
        ["idea-state", "idea-text", "idea-dates", "idea-realize", "detail-delete"].map((testId) =>
          Math.round(
            document.querySelector(`[data-testid=${testId}]`)!.getBoundingClientRect().top,
          ),
        ),
      );
    const before = await tops();

    const point = await read.evaluate((element) => {
      const node = element.firstChild as Text;
      const range = document.createRange();
      const start = node.data.indexOf("banc");
      range.setStart(node, start);
      range.setEnd(node, start + "banc".length);
      const at = range.getBoundingClientRect();
      return { x: at.left + at.width / 2, y: at.top + at.height / 2 };
    });
    await page.touchscreen.tap(point.x, point.y);
    await expect(input(page)).toBeFocused();
    const caret = await input(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart);
    expect(Math.abs(caret - "Repeindre le ba".length)).toBeLessThanOrEqual(2);
    // Below the text, « OK » takes its row; nothing else moves.
    const opened = await tops();
    expect(opened.map((top, index) => top - before[index]!)).toEqual([0, 0, 44, 44, 44]);

    // Return makes a line.
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("avant l'été");
    await leaveField(page, "ok");
    await expect(input(page)).toHaveCount(0);
    await expect(text(page)).toHaveText(`${BANC}\navant l'été`);
    expect(await stored(page, idea.id)).toMatchObject({
      title: idea.title,
      notes: `${BANC}\navant l'été`,
    });
    await undoing(page, t("ideas.edit.saved"));
    await expect(text(page)).toHaveText(BANC);
    expect(await tops()).toEqual(before);

    // The first line gives the title, in the same write, and « Annuler » gives both back.
    await typeInField(page, "text", "Repeindre la porte\nen vert");
    await leaveField(page, "tap");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Repeindre la porte");
    const written = await stored(page, idea.id);
    expect(written).toMatchObject({
      title: "Repeindre la porte",
      notes: "Repeindre la porte\nen vert",
    });
    expect(written.fieldsUpdatedAt.title).toBe(written.fieldsUpdatedAt.notes);
    await undoing(page, t("ideas.edit.saved"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(idea.title);
    expect(await stored(page, idea.id)).toMatchObject({ title: idea.title, notes: BANC });
    expect(await outboxIds(page, "outbox")).toEqual([idea.id]);
    await page.context().setOffline(false);
  });

  test("never empty, never cut", async ({ page }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    await openIdea(page, idea);
    await typeInField(page, "text", " \n ");
    await leaveField(page, "ok");
    await expect(input(page)).toHaveCount(0);
    await expect(text(page)).toHaveText(BANC);
    await expect(page.getByTestId("edit-message")).toHaveText(t("ideas.edit.blank"));
    await expect(toast(page)).toHaveCount(0);
    expect((await stored(page, idea.id)).notes).toBe(BANC);

    const long = "Une idée de plus. ".repeat(ITEM_TEXT_MAX_LENGTH / 17).trim();
    expect(long.length).toBeGreaterThan(ITEM_TEXT_MAX_LENGTH);
    await typeInField(page, "text", long);
    await leaveField(page, "escape");
    await expect(page.getByTestId("edit-message")).toHaveText(t("ideas.text.tooLong"));
    await expect(input(page)).toHaveValue(long);
    await page.getByTestId("edit-revert").click();
    await expect(input(page)).toHaveValue(BANC);
    await leaveField(page, "escape");
    await expect(input(page)).toHaveCount(0);
    expect((await stored(page, idea.id)).notes).toBe(BANC);
  });

  test("a finger just beside « OK » is « OK »", async ({ page }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    await openIdea(page, idea);
    await openField(page, "text");
    await page.keyboard.type("Vite : ");
    const { x, y, height } = (await page.getByTestId("edit-ok").boundingBox())!;
    await page.touchscreen.tap(x - 40, y + height / 2);
    await expect(input(page)).toHaveCount(0);
    await expect.poll(async () => (await stored(page, idea.id)).notes).toContain("Vite : ");
  });

  test("a state touched while the text is open saves both", async ({ page }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    await openIdea(page, idea);
    await openField(page, "text");
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" !");
    await page.getByTestId("idea-archive").tap();
    await expect(state(page)).toHaveText(t("status.archived"));
    await expect(text(page)).toHaveText(`${BANC} !`);
    await expect
      .poll(() => stored(page, idea.id))
      .toMatchObject({ notes: `${BANC} !`, status: "archived" });
  });

  test("a project's idea: its project, its day, its way back, then deleted", async ({ page }) => {
    await signInReady(page);
    const other = await seedProject(page, "Carnet");
    const { idea, project } = await seedFullIdea(page);
    await openIdea(page, idea);
    await expect(back(page)).toHaveText(project.name);
    await expect(back(page)).toHaveAttribute("href", `/projects/${project.id}`);

    const days = await openField(page, "realizedOn");
    await expect(days.getByRole("heading")).toHaveText(t("projectIdeas.detail.dayQuestion"));
    await days.getByTestId("date-sheet-yesterday").tap();
    await expect(days).toHaveCount(0);
    await expect.poll(() => stored(page, idea.id)).toMatchObject({ realizedOn: parisDateKey(-1) });
    await undo(page).tap();
    await expect.poll(() => stored(page, idea.id)).toMatchObject({ realizedOn: idea.realizedOn });
    await expect(toast(page)).toHaveCount(0);

    const projects = await openField(page, "project");
    await projects.getByRole("button", { name: other.name, exact: true }).tap();
    await expect(back(page)).toHaveText(other.name);
    await undo(page).tap();
    await expect(back(page)).toHaveText(project.name);
    await expect(toast(page)).toHaveCount(0);

    await page.getByTestId("detail-delete").tap();
    await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`, "u"));
    await undo(page).tap();
    await expect.poll(async () => (await stored(page, idea.id)).deletedAt).toBeNull();
  });

  test("an old `?edit=1` address opens the page and is cleaned, online and offline", async ({
    page,
  }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    const path = `/items/${idea.id}`;
    const opensClean = async () => {
      await expect(text(page)).toHaveText(BANC);
      await expect(page.getByTestId("detail-edit-bar")).toHaveCount(0);
      await expect(input(page)).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`${path}$`, "u"));
    };
    await page.goto(`${path}?edit=1`);
    await opensClean();
    await page.waitForFunction(async (url) => (await caches.match(url)) !== undefined, path);
    await page.context().setOffline(true);
    await page.goto(`${path}?edit=1`);
    await opensClean();
    await page.context().setOffline(false);
  });

  test("deleted on another device: the page says so, and brings it back", async ({ page }) => {
    await signInReady(page);
    const idea = await seedIdea(page, BANC);
    await openIdea(page, idea);
    await writeElsewhere(page, idea, { deletedAt: new Date().toISOString() });
    await expect(page.getByTestId("item-gone")).toHaveText(t("edit.gone"));
    await expect(back(page)).toHaveText(t("list.ideas"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(text(page)).toHaveText(BANC);
    expect((await stored(page, idea.id)).deletedAt).toBeNull();
  });

  test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page);
        await expectTargets(page);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      });
    };
    const bare = await seedIdea(page, "Un hamac");
    await openIdea(page, bare);
    await check("one line, with the hint");
    await openField(page, "text");
    await check("one line, open");

    const { idea } = await seedFullIdea(page);
    await seedProject(page, "Carnet");
    await openIdea(page, idea);
    await expect(fieldBox(page, "project").getByTestId("edit-change")).toBeVisible();
    await check("a project's idea, realised");
    await typeInField(page, "text", BANC);
    await leaveField(page, "ok");
    await expect(toast(page)).toBeVisible();
    await toast(page).hover();
    await check("with the toast");
    await openField(page, "realizedOn");
    await check("the day sheet");
  });

  test("whole at 320 px and 200 % text", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const project = await seedProject(page, "Développement-personnel-anticonstitutionnel");
    await seedProject(page, "Carnet");
    const idea = await seedIdea(
      page,
      `Garder https://exemple.test/${"chemin-tres-long-".repeat(6)}fin\npour plus tard`,
      { status: "realized", projectId: project.id, realizedOn: parisDateKey(-3) },
    );
    await openIdea(page, idea);
    await setScreen(page, 320, 200);
    await expect(fieldBox(page, "realizedOn")).toBeVisible();
    await expectWhole(page, "read", "main article");
    await expectApart(page, "read", "main article");
    await openField(page, "text");
    await page.keyboard.type("Oh ! ");
    await expectWhole(page, "text open", "main article");
    await expectApart(page, "text open", "main article");
    await leaveField(page, "ok");
    await expect(toast(page)).toBeVisible();
    await expectWhole(page, "toast", "main article");
    await openField(page, "realizedOn");
    await expectWhole(page, "day sheet", "main article");
  });
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the keyboard alone: each field found, changed, left and undone", async ({ page }) => {
    await signInReady(page);
    await seedProject(page, "Carnet");
    const { idea } = await seedFullIdea(page);
    await openIdea(page, idea);
    await expect(page.locator(changeButton("project"))).toBeVisible();
    const values = async () => ({ ...(await stored(page, idea.id)), fieldsUpdatedAt: null });
    const before = await values();
    const undoWithKeys = async () => {
      await expect(undo(page)).toBeVisible();
      expect(await values()).not.toEqual(before);
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect.poll(values).toEqual(before);
      await expect(toast(page)).toHaveCount(0);
    };

    await tabTo(page, button("text"));
    await expect(page.locator(button("text"))).toHaveText("Modifier l'idée");
    await page.keyboard.press("Enter");
    await expect(input(page)).toBeFocused();
    await page.keyboard.type(" Bientôt.");
    await page.keyboard.press("Escape");
    await expectFocusOn(page, button("text"));
    await undoWithKeys();

    await tabTo(page, button("realizedOn"));
    await page.keyboard.press("Enter");
    await tabTo(page, "dialog [data-testid=date-sheet-today]");
    await page.keyboard.press("Enter");
    await expectFocusOn(page, button("realizedOn"));
    await undoWithKeys();

    await openIdea(page, idea);
    await expect(page.locator(changeButton("project"))).toBeVisible();
    await expectVisibleFocus(page, { include: "main" });
  });

  test("in the split panel: edited there, the list follows; then « Ouvrir la fiche »", async ({
    page,
  }) => {
    test.slow();
    await signInReady(page);
    const [idea, next] = [await seedIdea(page, BANC), await seedIdea(page, "Un hamac")];
    await page.goto("/lists/ideas");
    await locators.itemLink(page, idea.title).first().click();
    const panel = page.getByRole("complementary", { name: t("item.detailPanel") });
    await expect(panel.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
    await expect(text(page)).toHaveText(BANC);
    await expectNoSeriousA11yViolations(page);
    await typeInField(page, "text", "Repeindre la porte\nen vert");
    await expectWhole(page, "open in the panel", "main aside");
    // Another idea chosen: the words are saved in the one they were typed in.
    await locators.itemLink(page, next.title).first().click();
    await expect(text(page)).toHaveText("Un hamac");
    await expect(locators.itemLink(page, "Repeindre la porte").first()).toBeVisible();
    expect((await stored(page, idea.id)).notes).toBe("Repeindre la porte\nen vert");
    expect((await stored(page, next.id)).notes).toBe("Un hamac");
    await undoing(page, t("ideas.edit.saved"));
    await expect(locators.itemLink(page, idea.title).first()).toBeVisible();

    await panel.getByTestId("detail-open-page").click();
    await expect(page).toHaveURL(new RegExp(`/items/${next.id}$`, "u"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Un hamac");
  });
});
