import { expect, test, type Page } from "@playwright/test";

import { ideaTitleFromText } from "../../src/domain/ideas/idea-text";

import { openSecondDevice, readLocalIdeas, signInReady, SYNC_WITHIN_MS } from "./ideas-helpers";
import { closeQuickAdd, locators, openItem, quickAdd, t } from "./list-helpers";
import { openListTab, openRowActions, row, rows, swipeRow } from "./list-row-helpers";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/** 021 US2: Bibliothèque › Idées — open first, then réalisées and archivées (SC-006, SC-014). */

test.use({ viewport: { width: 390, height: 844 } });

const BANC = "Repeindre le banc en bleu";
const RANDO_LINES = ["Week-end en montagne", "prévoir le train de nuit", "réserver le refuge"];
const RANDO = [...RANDO_LINES, "Randonnée au Pic du Midi"].join("\n");
const GUITARE = "Apprendre la guitare";
const RANDO_EDITED = "Week-end dans les Pyrénées";

async function openIdeas(page: Page): Promise<void> {
  await page.goto("/lists/ideas");
  await expect(page.getByRole("heading", { level: 1, name: t("list.ideas") })).toBeVisible();
}

/** Notes ideas from the list's + (quick add presets « Idée » there, FR-007). */
async function noteIdeas(page: Page, texts: string[]): Promise<void> {
  await locators.quickAddButton(page).click();
  await expect(quickAdd.chip(page, "idea")).toHaveAttribute("aria-pressed", "true");
  for (const text of texts) {
    await quickAdd.input(page).fill(text);
    await quickAdd.ideaSave(page).click();
    await expect(quickAdd.input(page)).toHaveValue("");
  }
  await expect(quickAdd.ideaSaved(page)).toContainText(`${texts.length} idée`);
  await closeQuickAdd(page);
}

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const cancel = (page: Page) => page.getByRole("button", { name: t("action.cancel"), exact: true });

test("Idées: tabs, swipes, the sheet, edit, delete and search, offline, then on a second device", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  // Bibliothèque lists « Idées » last, empty for now.
  await page.goto("/library");
  const entry = page.getByTestId("library-entry-ideas");
  await expect(entry).toContainText(t("list.ideas"));
  await expect(entry).toContainText(t("library.empty"));
  // Visit the pages online once, so offline loads find them in the cache.
  await page.goto("/search");
  await openIdeas(page);
  await expect(page.getByTestId("list-tab-open")).toHaveAttribute("aria-selected", "true");
  await page.context().setOffline(true);

  // Three ideas from the list's +.
  await noteIdeas(page, [BANC, RANDO, GUITARE]);
  await expect(page.getByTestId("list-count")).toHaveText("3 idées");
  await expect(rows(page)).toHaveCount(3);
  await expect(row(page, RANDO_LINES[0]!)).toContainText("notée aujourd'hui");
  // Newest first.
  await expect(rows(page).first()).toContainText(GUITARE);

  // Swipe right: « Réalisée », with « Annuler ».
  await swipeRow(row(page, BANC), "right");
  await expect(toast(page, `« ${BANC} » : ${t("status.realized")}`)).toBeVisible();
  await expect(row(page, BANC)).toHaveCount(0);
  await cancel(page).click();
  await expect(row(page, BANC)).toBeVisible();
  await swipeRow(row(page, BANC), "right");
  await expect(row(page, BANC)).toHaveCount(0);
  await openListTab(page, "realized");
  await expect(
    page.getByRole("heading", { name: `${t("list.group.recentlyDone.idea")} · 1` }),
  ).toBeVisible();
  await expect(row(page, BANC)).toContainText("réalisée aujourd'hui");

  // Archive from the action sheet, then reopen from « Archivées » with a swipe.
  await openListTab(page, "open");
  const sheet = await openRowActions(page, GUITARE);
  await expect(sheet.getByTestId("list-row-action-status-open")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sheet.getByTestId("list-row-action-status-archived").click();
  await expect(row(page, GUITARE)).toHaveCount(0);
  await openListTab(page, "archived");
  await expect(row(page, GUITARE)).toContainText("archivée aujourd'hui");
  await swipeRow(row(page, GUITARE), "right");
  await expect(toast(page, `« ${GUITARE} » : ${t("status.open")}`)).toBeVisible();
  await expect(row(page, GUITARE)).toHaveCount(0);

  // Leave the list on « Archivées »: it opens on « Ouvertes » again.
  await page.reload();
  await expect(page.getByTestId("list-tab-open")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, GUITARE)).toBeVisible();

  // Swipe left deletes; « Annuler la suppression » brings the idea back, still open.
  await swipeRow(row(page, RANDO_LINES[0]!), "left");
  await expect(page.getByText(t("item.deleted"))).toBeVisible();
  await expect(row(page, RANDO_LINES[0]!)).toHaveCount(0);
  await page.getByRole("button", { name: t("action.undo") }).click();
  await expect(row(page, RANDO_LINES[0]!)).toBeVisible();

  // The list search matches a word that is only on the fourth line.
  const search = page.getByPlaceholder(t("list.search.placeholder.idea"));
  await search.fill("pic du midi");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText(RANDO_LINES[0]!);
  await search.fill("");

  // The global search finds it too, with « Idée » and the matching line.
  await page.goto("/search");
  await page.getByPlaceholder(t("search.placeholder")).fill("pic du midi");
  const result = page.getByRole("listitem").filter({ hasText: RANDO_LINES[0]! });
  await expect(result).toContainText("Randonnée au Pic du Midi");
  await expect(result).toContainText(t("type.idea"));

  // Online once to open the idea page (offline route changes are not supported), then edit
  // its first line offline: the row title follows.
  await page.context().setOffline(false);
  await openIdeas(page);
  await openItem(page, RANDO_LINES[0]!);
  await expect(page.getByTestId("detail-back")).toContainText(t("list.ideas"));
  await expect(page.getByTestId("idea-state")).toHaveText(t("status.open"));
  await expect(page.getByTestId("idea-text")).toHaveText(RANDO);
  await page.context().setOffline(true);
  await page.getByTestId("detail-edit").click();
  const field = page.getByTestId("idea-edit-text");
  await expect(field).toHaveValue(RANDO);
  await field.fill("");
  await expect(page.getByTestId("idea-edit-save")).toBeDisabled();
  await expect(page.getByTestId("idea-edit-hint")).toHaveText(t("ideas.edit.empty"));
  await field.fill(RANDO.replace(RANDO_LINES[0]!, RANDO_EDITED));
  await page.getByTestId("idea-edit-save").click();
  await expect(page.getByTestId("item-save-status")).toHaveText(t("item.saved"));
  await expect(page.getByTestId("idea-text")).toContainText(RANDO_EDITED);
  await openIdeas(page);
  await expect(row(page, RANDO_EDITED)).toBeVisible();
  await expect(row(page, RANDO_LINES[0]!)).toHaveCount(0);

  const local = await readLocalIdeas(page);
  expect(local.map((idea) => [idea.title, idea.status])).toEqual([
    [BANC, "realized"],
    [RANDO_EDITED, "open"],
    [GUITARE, "open"],
  ]);

  // Online again: a second device shows the same list after one sync.
  await page.context().setOffline(false);
  const other = await openSecondDevice(browser, page);
  await expect(async () => {
    await openIdeas(other);
    await expect(rows(other)).toHaveCount(2, { timeout: 2_000 });
    await expect(row(other, RANDO_EDITED)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(other.getByTestId("list-count")).toHaveText("3 idées");
  await openListTab(other, "realized");
  await expect(row(other, BANC)).toBeVisible();
  await other.goto("/library");
  await expect(other.getByTestId("library-entry-ideas")).toContainText("3 idées");
  await other.context().close();
});

test("an idea's page: realise, reopen and archive, each with « Annuler »", async ({ page }) => {
  await signInReady(page);
  await openIdeas(page);
  await noteIdeas(page, ["Planter un cerisier\nprès du portail"]);
  await openItem(page, "Planter un cerisier");

  await expect(page.getByTestId("idea-text")).toHaveText("Planter un cerisier\nprès du portail");
  await expect(page.getByTestId("idea-dates")).toHaveText("Notée aujourd'hui");
  await expect(page.getByTestId("detail-linked")).toHaveCount(0);

  await page.getByTestId("idea-realize").click();
  await expect(page.getByTestId("idea-state")).toHaveText(t("status.realized"));
  await expect(page.getByTestId("idea-dates")).toHaveText(
    "Notée aujourd'hui · Réalisée aujourd'hui",
  );
  await cancel(page).click();
  await expect(page.getByTestId("idea-state")).toHaveText(t("status.open"));

  await page.getByTestId("idea-archive").click();
  await expect(page.getByTestId("idea-state")).toHaveText(t("status.archived"));
  await expect(page.getByTestId("idea-reopen")).toBeVisible();
  await expect(page.getByTestId("idea-realize")).toBeVisible();
  await page.getByTestId("idea-reopen").click();
  await expect(page.getByTestId("idea-state")).toHaveText(t("status.open"));
  expect((await readLocalIdeas(page))[0]!.status).toBe("open");
});

/** 021 T2153: an idea noted `age` days ago, straight into the local store. */
function seededIdea(text: string, age: number) {
  const createdAt = `${parisDateKey(-age)}T10:00:00.000Z`;
  return buildItem(
    { type: "idea", title: ideaTitleFromText(text), notes: text, status: "open", createdAt },
    { title: createdAt, notes: createdAt, status: createdAt },
  );
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** The screen's own content fits its width (at 200 % the shared bottom bar is not ours to judge). */
const mainFits = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    return main.scrollWidth <= main.clientWidth;
  });

test("edge cases: 2 000 characters at 320 px, 200 % text, a pasted CRLF text", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await signInReady(page);
  await waitForTodayReady(page);
  // One line of 2 000 characters, with a long unbroken address inside.
  const words = `Garder https://exemple.test/${"chemin-tres-long-".repeat(10)}fin pour plus tard `;
  const long = words
    .repeat(Math.ceil(2_000 / words.length))
    .slice(0, 2_000)
    .trimEnd();
  const old = seededIdea(long, 30);
  await seedLocal(page, { items: [old] });

  // Aujourd'hui: the card wraps.
  await page.reload();
  await waitForTodayReady(page);
  await expect(page.getByTestId("today-idea-resurfacing")).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);

  // The list and the page wrap too.
  await openIdeas(page);
  await expect(rows(page)).toHaveCount(1);
  expect(await noHorizontalScroll(page)).toBe(true);
  await page.goto(`/items/${old.id}`);
  await expect(page.getByTestId("idea-text")).toHaveText(long);
  expect(await noHorizontalScroll(page)).toBe(true);

  // 200 % text: the page and the card stay readable, their buttons on screen.
  const zoom = (size: string) =>
    page.evaluate((value) => {
      document.documentElement.style.fontSize = value;
    }, size);
  await zoom("200%");
  expect(await mainFits(page)).toBe(true);
  const realize = (await page.getByTestId("idea-realize").boundingBox())!;
  expect(realize.x + realize.width).toBeLessThanOrEqual(320);
  await page.goto("/");
  await waitForTodayReady(page);
  await zoom("200%");
  const card = page.getByTestId("today-idea-resurfacing");
  await expect(card).toBeVisible();
  expect(await mainFits(page)).toBe(true);
  for (const id of ["realize", "archive", "later"]) {
    const box = (await card.getByTestId(`today-idea-resurfacing-${id}`).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await zoom("");

  // A text pasted with Windows line breaks is stored with « \n ».
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("today-capture-idea").click();
  await expect(quickAdd.input(page)).toBeFocused();
  await page.evaluate(() =>
    navigator.clipboard.writeText("Acheter des graines\r\nde tomates anciennes\r\n"),
  );
  await page.keyboard.press("ControlOrMeta+V");
  await expect(quickAdd.input(page)).toHaveValue("Acheter des graines\nde tomates anciennes\n");
  await quickAdd.ideaSave(page).click();
  await expect(quickAdd.input(page)).toHaveValue("");
  await closeQuickAdd(page);
  const pasted = (await readLocalIdeas(page)).find((idea) => idea.title === "Acheter des graines");
  expect(pasted?.notes).toBe("Acheter des graines\nde tomates anciennes");
});
