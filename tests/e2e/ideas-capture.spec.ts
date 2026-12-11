import { expect, test, type Locator } from "@playwright/test";

import {
  measureCount,
  openSecondDevice,
  PHONE,
  readLocalIdeas,
  signInReady,
  SYNC_WITHIN_MS,
} from "./ideas-helpers";
import { closeQuickAdd, locators, quickAdd, quickAddAddButton, t } from "./list-helpers";

/** 021 US1: note an idea in a few seconds, offline, with line breaks (SC-001, SC-003). */

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

async function tap(locator: Locator, taps: { count: number }): Promise<void> {
  taps.count += 1;
  await locator.click();
}

const FIRST = "Appeler Léa pour le pique-nique";
const RANDO_LINES = [
  "Randonnée du lac",
  "partir à 6 h",
  "",
  "prendre la frontale",
  "et le thermos",
];
const RANDO = RANDO_LINES.join("\n");
const CHAINED = "Lire le guide des refuges";
const FROM_ALL = "Offrir un herbier à Sam";

test("captures ideas offline in 2 then 3 taps, keeps them after an offline reload, and syncs them", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  // Visit Livres online once so the offline navigation finds the page in the cache.
  await page.goto("/lists/books");
  await expect(locators.quickAddButton(page)).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("today-capture-idea")).toBeVisible();
  await page.context().setOffline(true);

  // Aujourd'hui: the shortcut, then « Noter l'idée » — 2 taps plus typing.
  const shortcut = page.getByTestId("today-capture-idea");
  await expect(shortcut).toHaveAccessibleName(t("today.capture.ideaLabel"));
  const box = await shortcut.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  const fromToday = { count: 0 };
  await tap(shortcut, fromToday);
  await expect(quickAdd.chip(page, "idea")).toHaveAttribute("aria-pressed", "true");
  await expect(quickAdd.input(page)).toBeFocused();
  await expect(quickAdd.input(page)).toHaveAttribute("placeholder", t("quickAdd.idea.placeholder"));
  await expect(quickAdd.sheet(page).getByTestId("quick-add-idea-hint")).toHaveText(
    t("quickAdd.idea.hint"),
  );
  // The « Idée » chip fetches nothing: no network line, even offline.
  await expect(quickAdd.catalogStatus(page)).toHaveCount(0);
  await quickAdd.input(page).fill(FIRST);
  await expect(quickAdd.ideaSave(page)).toContainText(t("quickAdd.idea.save"));
  await tap(quickAdd.ideaSave(page), fromToday);
  await expect(quickAdd.ideaSaved(page)).toHaveText(`1 idée notée : ${FIRST}`);
  await expect(quickAdd.input(page)).toHaveValue("");
  await expect(quickAdd.input(page)).toBeFocused();
  expect(fromToday.count).toBe(2);
  expect(await measureCount(page, "muni:idea-capture")).toBeGreaterThanOrEqual(1);
  expect(await measureCount(page, "muni:idea-save")).toBeGreaterThanOrEqual(1);
  await closeQuickAdd(page);

  // Livres: +, the « Idée » chip, then « Noter l'idée » — 3 taps; Return adds a line.
  await page.goto("/lists/books");
  const fromBooks = { count: 0 };
  await tap(locators.quickAddButton(page), fromBooks);
  await expect(quickAdd.chip(page, "book")).toHaveAttribute("aria-pressed", "true");
  await tap(quickAdd.chip(page, "idea"), fromBooks);
  await expect(quickAdd.input(page)).toBeFocused();
  for (const [index, line] of RANDO_LINES.entries()) {
    if (index > 0) await page.keyboard.press("Enter");
    if (line !== "") await page.keyboard.type(line);
  }
  await expect(quickAdd.input(page)).toHaveValue(RANDO);
  await expect(quickAdd.ideaSave(page)).toContainText(RANDO_LINES[0]!);
  await tap(quickAdd.ideaSave(page), fromBooks);
  await expect(quickAdd.ideaSaved(page)).toHaveText(`1 idée notée : ${RANDO_LINES[0]}`);
  expect(fromBooks.count).toBe(3);

  // Chaining: Ctrl + Return saves the next one, the footer counts both.
  await page.keyboard.type(CHAINED);
  await page.keyboard.press("Control+Enter");
  await expect(quickAdd.ideaSaved(page)).toHaveText(
    `2 idées notées : ${RANDO_LINES[0]}, ${CHAINED}`,
  );
  await expect(quickAdd.input(page)).toHaveValue("");
  await expect(quickAdd.input(page)).toBeFocused();

  // Under « Tout », Return never adds a line; choosing « Idée » keeps the text and the focus.
  await quickAdd.chip(page, "all").click();
  await page.keyboard.type(FROM_ALL);
  await page.keyboard.press("Enter");
  await expect(quickAdd.input(page)).toHaveValue(FROM_ALL);
  await quickAdd.chip(page, "idea").click();
  await expect(quickAdd.input(page)).toHaveValue(FROM_ALL);
  await expect(quickAdd.input(page)).toBeFocused();

  // Back on « Tout », the « Autre » row « Idée « … » » saves it, right after the souvenir row.
  await quickAdd.chip(page, "all").click();
  const kinds = await quickAdd
    .manualRows(page)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-manual")));
  expect(kinds.slice(0, 2)).toEqual(["souvenir", "idea"]);
  const row = quickAdd.manualRow(page, "idea");
  await expect(row).toContainText(`Idée « ${FROM_ALL} »`);
  await quickAddAddButton(row).click();
  await expect(row).toHaveAttribute("data-state", "added");
  await closeQuickAdd(page);

  // Still offline: the cached page reloads and the store holds the four texts exactly.
  await page.reload();
  await expect(locators.quickAddButton(page)).toBeVisible();
  const stored = await readLocalIdeas(page);
  expect(stored.map((idea) => idea.notes)).toEqual([FIRST, RANDO, CHAINED, FROM_ALL]);
  expect(stored.map((idea) => idea.title)).toEqual([FIRST, RANDO_LINES[0], CHAINED, FROM_ALL]);
  expect(stored.every((idea) => idea.status === "open")).toBe(true);

  // Online again: a second device holds them after one sync.
  await page.context().setOffline(false);
  const other = await openSecondDevice(browser, page);
  await expect(async () => {
    await other.goto("/");
    await expect(other.getByTestId("today-greeting")).toBeVisible({ timeout: 2_000 });
    const synced = await readLocalIdeas(other);
    expect(synced.map((idea) => idea.notes)).toEqual([FIRST, RANDO, CHAINED, FROM_ALL]);
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await other.context().close();
});

test("a text over 50 000 characters cannot be saved and says why", async ({ page }) => {
  await signInReady(page);
  await page.getByTestId("today-capture-idea").click();
  await expect(quickAdd.input(page)).toBeFocused();
  await quickAdd.input(page).fill("a".repeat(50_001));
  await expect(quickAdd.ideaSave(page)).toHaveCount(0);
  await expect(quickAdd.sheet(page).getByTestId("quick-add-idea-too-long")).toHaveText(
    t("ideas.text.tooLong"),
  );
  // Blank text: nothing to save either.
  await quickAdd.input(page).fill(" \n  \n");
  await expect(quickAdd.ideaSave(page)).toHaveCount(0);
  await expect(quickAdd.sheet(page).getByTestId("quick-add-idea-too-long")).toHaveCount(0);
});
