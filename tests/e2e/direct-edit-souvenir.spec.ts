import { expect, test, type Locator, type Page } from "@playwright/test";

import type { Souvenir } from "../../src/domain/souvenir";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  fieldNames,
  leaveField,
  openField,
  outboxIds,
  seedBareSouvenir,
  seedFullSouvenir,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import { closePicker, picker } from "./people-places-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 stage 1 (T2830): a souvenir is changed where it is read. No « Modifier », no « Enregistrer »,
 * everything offline; each « Annuler » gives the exact value back.
 */
test.use(PHONE);

const box = (page: Page, field: string) => page.locator(`[data-field="${field}"]`);
const read = (page: Page, field: string) => box(page, field).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const add = (page: Page, field: string) => page.locator(`[data-add="${field}"]`);
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const chips = (page: Page, field: "with" | "where") =>
  box(page, field).getByTestId("souvenir-entity-chip");
const stored = async (page: Page, id: string) =>
  (await storedRow<Souvenir>(page, "souvenirs", id))!;

/** Online once, so the page is there; then without the network. */
async function openOffline(page: Page, souvenir: Souvenir): Promise<void> {
  await page.goto(`/souvenirs/${souvenir.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(souvenir.title);
  await expect(page.getByTestId("souvenir-linked")).toBeVisible();
  await page.context().setOffline(true);
}

/** Where the middle of `word` is on the screen. */
function pointOf(text: Locator, word: string): Promise<{ x: number; y: number }> {
  return text.evaluate((element, wanted) => {
    const node = element.firstChild as Text;
    const start = node.data.indexOf(wanted);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + wanted.length);
    const at = range.getBoundingClientRect();
    return { x: at.left + at.width / 2, y: at.top + at.height / 2 };
  }, word);
}

/** The top of every named element of the page, but the field being edited and what holds it. */
function tops(page: Page, except: string): Promise<Record<string, number>> {
  return page.evaluate((field) => {
    const found: Record<string, number> = {};
    const own = `[data-field="${field}"]`;
    const named = document.querySelectorAll<HTMLElement>("main [data-testid], main [data-field]");
    named.forEach((element) => {
      if (element.closest(own) || element.querySelector(own) || !element.checkVisibility()) return;
      const name = element.dataset.testid ?? element.dataset.field;
      const same = Object.keys(found).filter((key) => key.startsWith(`${name}#`)).length;
      found[`${name}#${same}`] = Math.round(element.getBoundingClientRect().top + window.scrollY);
    });
    return found;
  }, except);
}

test("the title and the story, touched, changed and undone", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page, { title: "Dîner chez Lea au bord du lac" });
  await openOffline(page, souvenir);
  await page.getByTestId("edit-hint-ok").tap();
  await expect(page.getByTestId("edit-hint")).toHaveCount(0);
  await expect(chips(page, "with")).toHaveCount(1);
  await expect(chips(page, "where")).toHaveCount(1);

  // Touched: the cursor is in the word, and nothing else moves (US1 AS1).
  const before = await tops(page, "title");
  expect(Object.keys(before).length).toBeGreaterThan(8);
  const point = await pointOf(read(page, "title"), "Lea");
  const height = (await box(page, "title").boundingBox())!.height;
  await page.touchscreen.tap(point.x, point.y);
  await expect(input(page)).toBeFocused();
  const caret = await input(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart);
  expect(Math.abs(caret - "Dîner chez Le".length)).toBeLessThanOrEqual(2);
  expect(await tops(page, "title")).toEqual(before);
  expect((await box(page, "title").boundingBox())!.height).toBe(height);
  await leaveField(page, "escape");
  await expect(input(page)).toHaveCount(0);
  expect(await tops(page, "title")).toEqual(before);
  await expect(toast(page)).toHaveCount(0);

  // Return validates one line; « Annuler » gives the exact title back (US1 AS2).
  await typeInField(page, "title", "Dîner chez Léa au bord du lac");
  await leaveField(page, "enter");
  await expect(toast(page)).toContainText(t("edit.saved.title"));
  expect((await stored(page, souvenir.id)).title).toBe("Dîner chez Léa au bord du lac");
  await undo(page).tap();
  await expect(read(page, "title")).toHaveText(souvenir.title);
  expect((await stored(page, souvenir.id)).title).toBe(souvenir.title);
  await expect(toast(page)).toHaveCount(0);

  // A tap on empty ground saves too.
  await typeInField(page, "title", "Dîner chez Léa");
  await leaveField(page, "tap");
  await expect(input(page)).toHaveCount(0);
  await expect(read(page, "title")).toHaveText("Dîner chez Léa");
  await expect(toast(page)).toContainText(t("edit.saved.title"));

  // The story: what is above stays, what is below makes room for « OK » only (US1 AS3).
  const around = await tops(page, "body");
  await read(page, "body").tap();
  await expect(input(page)).toBeFocused();
  const opened = await tops(page, "body");
  const moves = new Set(Object.keys(around).map((name) => opened[name]! - around[name]!));
  expect([...moves].sort((a, b) => a - b)).toEqual([0, 44]);
  await input(page).evaluate((el: HTMLTextAreaElement) =>
    el.setSelectionRange(el.value.length, el.value.length),
  );
  await page.keyboard.press("Enter");
  await page.keyboard.type("On y retourne en mai.");
  await leaveField(page, "ok");
  await expect(input(page)).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.body"));
  expect((await stored(page, souvenir.id)).body).toBe(`${souvenir.body}\nOn y retourne en mai.`);
  await undo(page).tap();
  await expect(read(page, "body")).toHaveText(souvenir.body!);
  expect(await tops(page, "body")).toEqual(around);

  // Kept without the network, after a reload.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dîner chez Léa");
  await expect(read(page, "body")).toHaveText(souvenir.body!);
});

test("a title is never empty, and a text too long is never cut", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);

  await typeInField(page, "title", "   ");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveText(t("edit.titleBack"));
  await expect(read(page, "title")).toHaveText(souvenir.title);

  const long = "é".repeat(201);
  await typeInField(page, "title", long);
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-message")).toHaveText(t("memories.error.titleTooLong"));
  await expect(input(page)).toHaveValue(long);
  // Another text doesn't open over it.
  await read(page, "body").tap();
  await expect(input(page)).toHaveValue(long);
  await page.getByTestId("edit-revert").tap();
  await expect(input(page)).toHaveValue(souvenir.title);
  await leaveField(page, "enter");
  await expect(input(page)).toHaveCount(0);
  expect(await outboxIds(page, "souvenirOutbox")).toEqual([]);
});

test("a long text opens at the touched word, without moving the page", async ({ page }) => {
  await signInReady(page);
  const evenings = Array.from({ length: 120 }, (_, index) => `Soir ${index + 1}, au bord du lac.`);
  const { souvenir } = await seedFullSouvenir(page, { body: evenings.join("\n\n") });
  await openOffline(page, souvenir);

  const text = read(page, "body");
  await text.evaluate((element) => {
    const { top, height } = element.getBoundingClientRect();
    window.scrollBy({ top: top + height / 2 - 300, behavior: "instant" });
  });
  const point = await pointOf(text, "Soir 60");
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(1_000);
  await page.touchscreen.tap(point.x, point.y);
  await expect(input(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  const around = await input(page).evaluate((el: HTMLTextAreaElement) =>
    el.value.slice(el.selectionStart - 8, el.selectionStart + 8),
  );
  expect(around).toContain("ir 6");
});

test("« Annuler » leaves the other text being typed open", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);

  await typeInField(page, "title", "Autre titre");
  await read(page, "body").tap();
  await expect(input(page)).toHaveJSProperty("value", souvenir.body);
  await expect(toast(page)).toContainText(t("edit.saved.title"));
  await page.keyboard.type("Encore. ");
  await undo(page).tap();
  await expect(read(page, "title")).toHaveText(souvenir.title);
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue(/Encore\. /u);
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.saved.body"));
  expect(await stored(page, souvenir.id)).toMatchObject({ title: souvenir.title });
});

test("a finger that scrolls opens nothing", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page, { body: "Un long soir.\n".repeat(60) });
  await openOffline(page, souvenir);

  const { x, y } = await pointOf(read(page, "body"), "soir");
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y: at }],
    });
  await send("touchStart", y);
  for (let step = 1; step <= 8; step += 1) await send("touchMove", y - step * 20);
  await send("touchEnd", y - 160);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  await expect(input(page)).toHaveCount(0);
});

test("the « + » line fills a bare souvenir, then is gone", async ({ page }) => {
  await signInReady(page);
  await seedPerson(page, "Camille");
  const souvenir = await seedBareSouvenir(page);
  await openOffline(page, souvenir);
  expect(await fieldNames(page)).toEqual({
    fields: ["favourite", "date", "title"],
    adds: ["body", "mood", "with", "where"],
  });

  // Opened and left empty: the button is back, nothing was written (US2 AS3).
  await add(page, "body").tap();
  await expect(input(page)).toBeFocused();
  await expect(add(page, "body")).toHaveCount(0);
  await leaveField(page, "tap");
  await expect(add(page, "body")).toBeVisible();
  await add(page, "mood").tap();
  await expect(page.getByTestId("edit-option")).toHaveCount(8);
  await leaveField(page, "tap");
  await expect(add(page, "mood")).toBeVisible();
  await add(page, "with").tap();
  await closePicker(page);
  await expect(toast(page)).toHaveCount(0);
  expect(await outboxIds(page, "souvenirOutbox")).toEqual([]);

  await add(page, "body").tap();
  await page.keyboard.type("Le lac était lisse.");
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.added.body"));
  await expect(read(page, "body")).toHaveText("Le lac était lisse.");

  // The moods open above the line, and the one chosen joins the header (US2 AS2, D15).
  await add(page, "mood").tap();
  const choices = page.locator("[data-field=mood][data-open]");
  const top = async (target: Locator) => (await target.boundingBox())!.y;
  expect(await top(choices)).toBeGreaterThan(await top(box(page, "body")));
  expect(await top(choices)).toBeLessThan(await top(page.getByTestId("edit-add-line")));
  await choices.getByRole("button", { name: t("books.mood.joyeux"), exact: true }).tap();
  await expect(choices).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.added.mood"));
  await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.joyeux"));
  expect(await top(box(page, "mood"))).toBeLessThan(await top(box(page, "body")));

  await add(page, "with").tap();
  await picker(page).getByTestId("link-picker-result").filter({ hasText: "Camille" }).tap();
  await closePicker(page);
  await expect(toast(page)).toContainText(t("edit.added.with_one"));
  await add(page, "where").tap();
  await picker(page).getByRole("searchbox").fill("Lac d'Aiguebelette");
  await picker(page).getByTestId("link-picker-create-place").tap();
  await closePicker(page);
  await expect(chips(page, "where")).toHaveText(["Lac d'Aiguebelette"]);
  await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
  // Each field once (FR-003).
  expect(await fieldNames(page)).toEqual({
    fields: ["favourite", "date", "title", "mood", "body", "with", "where"],
    adds: [],
  });

  // Emptied: its button comes back.
  await typeInField(page, "body", "");
  await leaveField(page, "ok");
  await expect(toast(page)).toContainText(t("edit.removed.body"));
  await expect(add(page, "body")).toBeVisible();
});

test("the mood is changed, then removed, where it is", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);

  const choices = await openField(page, "mood");
  const story = (await box(page, "body").boundingBox())!.y;
  expect((await choices.boundingBox())!.y).toBeLessThan(story);
  const option = (key: "joyeux" | "apaisant") =>
    box(page, "mood").getByRole("button", { name: t(`books.mood.${key}`), exact: true });
  await expect(option("joyeux")).toHaveAttribute("aria-pressed", "true");
  await option("apaisant").tap();
  await expect(toast(page)).toContainText(t("edit.saved.mood"));
  await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));

  await openField(page, "mood");
  await option("apaisant").tap();
  await expect(toast(page)).toContainText(t("edit.removed.mood"));
  await expect(page.getByTestId("souvenir-mood")).toHaveCount(0);
  await expect(add(page, "mood")).toBeVisible();
  await undo(page).tap();
  await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));
  expect((await stored(page, souvenir.id)).mood).toBe("apaisant");
});

test("the date, in a small sheet", async ({ page }) => {
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);
  const sheet = page.getByTestId("date-sheet");
  const day = async () => (await stored(page, souvenir.id)).occurredOn;

  await openField(page, "date");
  await expect(sheet.getByRole("button", { name: t("action.save") })).toHaveCount(0);
  await page.getByTestId("date-sheet-yesterday").tap();
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.saved.date"));
  expect(await day()).toBe(parisDateKey(-1));
  await undo(page).tap();
  await expect.poll(day).toBe(souvenir.occurredOn);

  // « Autre jour… »: saved when it is left, never while it turns.
  await openField(page, "date");
  await page.getByTestId("date-sheet-other").tap();
  await page.getByTestId("date-sheet-input").fill("2024-06-01");
  expect(await day()).toBe(souvenir.occurredOn);
  await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("souvenir-date")).toHaveText("Samedi 1er juin 2024");
  await expect(toast(page)).toContainText(t("edit.saved.date"));
});

test("« Avec »: each pick is saved, one « Annuler » undoes the sheet", async ({ page }) => {
  await signInReady(page);
  await seedPerson(page, "Camille");
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);

  await box(page, "with").getByTestId("edit-change").tap();
  await picker(page).getByTestId("link-picker-result").filter({ hasText: "Camille" }).tap();
  await expect
    .poll(async () => (await stored(page, souvenir.id)).links.length)
    .toBe(souvenir.links.length + 1);
  await picker(page).getByRole("searchbox").fill("Noé");
  await picker(page).getByTestId("link-picker-create-person").tap();
  await expect(picker(page).getByTestId("link-picker-selected")).toHaveCount(3);
  // Typed and not picked: nobody (FR-014).
  await picker(page).getByRole("searchbox").fill("Personne");
  await closePicker(page);
  await expect(chips(page, "with")).toHaveText(["Léa", "Camille", "Noé"]);
  await expect(toast(page)).toContainText(t("edit.saved.with"));

  await undo(page).tap();
  await expect(chips(page, "with")).toHaveText(["Léa"]);
  expect((await stored(page, souvenir.id)).links).toEqual(souvenir.links);
  // The person this sheet created is gone too, the one already known stays.
  await box(page, "with").getByTestId("edit-change").tap();
  await expect(picker(page).getByTestId("link-picker-result")).toHaveCount(2);
  await closePicker(page);
  await expect(toast(page)).toHaveCount(0);

  // A chip opens its page, as before (US3 AS4).
  await page.context().setOffline(false);
  await chips(page, "with").tap();
  await expect(page.getByTestId("person-name-title")).toHaveText("Léa");
});

test("the heart touched while the title is open saves both", async ({ page }) => {
  await signInReady(page);
  const souvenir = await seedBareSouvenir(page);
  await openOffline(page, souvenir);
  const heart = page.getByTestId("souvenir-favourite");
  await expect(heart).toHaveAttribute("aria-pressed", "false");

  await typeInField(page, "title", "Balade au grand lac");
  await heart.tap();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(input(page)).toHaveCount(0);
  await expect(toast(page)).toContainText(t("edit.added.favourite"));
  expect(await stored(page, souvenir.id)).toMatchObject({
    title: "Balade au grand lac",
    favourite: true,
  });

  await undo(page).tap();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await expect(read(page, "title")).toHaveText("Balade au grand lac");
});

test("a hundred openings without a change write nothing", async ({ page }) => {
  test.slow();
  await signInReady(page);
  const { souvenir } = await seedFullSouvenir(page);
  await openOffline(page, souvenir);
  for (let round = 0; round < 50; round += 1) {
    await read(page, "title").tap();
    await expect(input(page)).toHaveJSProperty("value", souvenir.title);
    await read(page, "body").tap();
    await expect(input(page)).toHaveJSProperty("value", souvenir.body);
    await leaveField(page, round % 2 === 0 ? "ok" : "escape");
    await expect(input(page)).toHaveCount(0);
  }
  expect(await outboxIds(page, "souvenirOutbox")).toEqual([]);
  expect(await stored(page, souvenir.id)).toEqual(souvenir);
  await expect(toast(page)).toHaveCount(0);
});

test("the hint shows under the header, and goes with the first edit", async ({ page }) => {
  await signInReady(page);
  const souvenir = await seedBareSouvenir(page);
  await openOffline(page, souvenir);
  await expect(page.getByTestId("edit-hint")).toContainText(t("edit.hint.touch"));
  await typeInField(page, "title", "Balade");
  await leaveField(page, "enter");
  await expect(page.getByTestId("edit-hint")).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Balade");
  await expect(page.getByTestId("edit-hint")).toHaveCount(0);
});

test.describe("with a mouse", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });

  test("selecting words opens nothing", async ({ page }) => {
    await signInReady(page);
    const { souvenir } = await seedFullSouvenir(page);
    await openOffline(page, souvenir);
    await expect(page.getByTestId("edit-hint")).toContainText(t("edit.hint.mouse"));

    const from = await pointOf(read(page, "body"), "On");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 90, from.y, { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => getSelection()?.toString().length)).toBeGreaterThan(3);
    await expect(input(page)).toHaveCount(0);
    // The click that drops the selection opens nothing either; the next one does.
    await page.mouse.click(from.x, from.y);
    await expect(input(page)).toHaveCount(0);
    await page.mouse.click(from.x, from.y);
    await expect(input(page)).toBeFocused();
  });
});
