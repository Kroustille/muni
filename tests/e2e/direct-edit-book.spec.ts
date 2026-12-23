import { expect, test, type Locator, type Page } from "@playwright/test";

import { itemToWire, type Item } from "../../src/domain/item";
import type { BookQuote } from "../../src/domain/book-quote";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  fieldNames,
  killAndReopen,
  leaveField,
  openField,
  outboxIds,
  seedBareBook,
  seedFullBook,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import {
  completeQuickAdd,
  fillQuickAdd,
  locators,
  openQuickAddType,
  tapQuickAddManualRow,
} from "./list-helpers";
import { buildItem, buildReadingDays, parisDateKey, seedLocal, storedDays } from "./today-helpers";

/**
 * 028 stage 2 (T2856): a book, a film or a series is changed where it is read, on its page and in
 * the split panel. No « Modifier », no « Enregistrer »; each « Annuler » gives the exact value back.
 */

const box = (page: Page, field: string) => page.locator(`[data-field="${field}"][data-pattern]`);
const read = (page: Page, field: string) => box(page, field).getByTestId("edit-read");
const line = (page: Page, field: string) =>
  page.locator(`[data-testid=edit-setting][data-field="${field}"]`);
const input = (page: Page) => page.getByTestId("edit-input");
const add = (page: Page, field: string) => page.locator(`[data-add="${field}"]`);
const more = (page: Page) => page.getByTestId("edit-add-more");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const celebration = (page: Page) => page.getByTestId("celebration-toast");
const status = (page: Page, name: string) =>
  page.getByTestId("detail-status").getByRole("tab", { name });
const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;

const UNDO_MS = 5_000;

async function openWork(page: Page, item: Item): Promise<void> {
  await page.goto(`/items/${item.id}`);
  await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.title);
}

/** Online once, so the page is there; then without the network. */
async function openOffline(page: Page, item: Item): Promise<void> {
  await openWork(page, item);
  await expect(page.getByTestId("detail-linked")).toBeVisible();
  await page.context().setOffline(true);
}

/** The toast says it; « Annuler » is tapped, and the toast goes. */
async function undoing(page: Page, message: string): Promise<void> {
  await expect(toast(page)).toContainText(message);
  await undo(page).tap();
  await expect(undo(page)).toHaveCount(0);
}

/** Wholly on the first screen, above the bottom bar. */
async function expectOnFirstScreen(page: Page, target: Locator): Promise<void> {
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const bar = (await page.getByRole("navigation", { name: t("nav.bottom") }).boundingBox())!;
  const { y, height } = (await target.boundingBox())!;
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y + height).toBeLessThanOrEqual(bar.y);
}

/** This item as another device sends it. */
async function writeElsewhere(page: Page, item: Item, change: Partial<Item>): Promise<void> {
  const stamp = `${Date.now()}-0-e2e00000-0000-4000-8000-000000000028`;
  const fieldsUpdatedAt = Object.fromEntries(Object.keys(change).map((key) => [key, stamp]));
  const response = await page.request.post("/api/sync/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { items: [itemToWire({ ...item, ...change, fieldsUpdatedAt })] },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("a book, then a film: the title changed where it is read, and undone", async ({ page }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    const film = buildItem({ type: "movie", title: "Perfect Days", mediaKind: "film" });
    await seedLocal(page, { items: [film] });
    for (const work of [book, film]) {
      await openWork(page, work);
      await typeInField(page, "title", "Un autre titre");
      await leaveField(page, "enter");
      await expect(toast(page)).toContainText(t("edit.saved.title"));
      expect((await stored(page, work.id)).title).toBe("Un autre titre");
      await undoing(page, t("edit.saved.title"));
      await expect(read(page, "title")).toHaveText(work.title);
      expect((await stored(page, work.id)).title).toBe(work.title);
    }
  });

  test("a finished book reads like a page: the essentials first, its settings on lines", async ({
    page,
  }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openWork(page, book);
    // SC-006: the title, the cover, the status and the stars.
    await expectOnFirstScreen(page, page.getByTestId("detail-hero"));
    await expectOnFirstScreen(page, read(page, "title"));
    await expectOnFirstScreen(page, page.getByTestId("detail-stars"));
    await expectOnFirstScreen(page, page.getByTestId("detail-status"));

    await expect(page.getByTestId("edit-setting")).toHaveCount(5);
    await expect(line(page, "tags")).toContainText("roman");
    await expect(line(page, "series")).toContainText("Les Vols");
    await expect(line(page, "loan")).toContainText("Alex");
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
    // Each field once (SC-003).
    const { fields } = await fieldNames(page);
    expect(new Set(fields).size).toBe(fields.length);
  });

  test("a bare book: no « Rangement », four « + » and « Autres… »", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openWork(page, book);
    for (const target of [read(page, "title"), page.getByTestId("detail-status")]) {
      await expectOnFirstScreen(page, target);
    }
    await expect(page.getByTestId("edit-settings")).toHaveCount(0);
    expect((await fieldNames(page)).adds).toEqual(["notes", "recommendedBy", "tags", "loan"]);
    await more(page).tap();
    await expect(more(page)).toHaveCount(0);
    // « Autre édition » comes once the library is read.
    await expect(add(page, "edition")).toBeVisible();
    expect((await fieldNames(page)).adds).toEqual([
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "author",
      "mood",
      "pace",
      "series",
      "notOwned",
      "edition",
    ]);
  });

  test("« Rangement », offline: série and tome together, ambiance, tags, not at home", async ({
    page,
  }) => {
    await signInReady(page);
    const book = await seedBareBook(page, "Dune");
    await seedLocal(page, {
      items: [buildItem({ type: "book", title: "Fondation", tags: ["SF"] })],
    });
    await openOffline(page, book);

    await more(page).tap();
    await add(page, "series").tap();
    await expect(input(page)).toHaveCount(2);
    await expect(input(page).first()).toBeFocused();
    await page.keyboard.type("Dune");
    // From the name to the tome, nothing is saved yet (US5 AS2).
    await input(page).nth(1).tap();
    await page.keyboard.type("1");
    expect(await outboxIds(page, "outbox")).toEqual([]);
    await leaveField(page, "tap");
    await expect(toast(page)).toContainText(t("edit.added.series"));
    await expect(line(page, "series")).toContainText(/Dune.*1/u);
    expect(await stored(page, book.id)).toMatchObject({ seriesName: "Dune", seriesPosition: 1 });
    await undoing(page, t("edit.added.series"));
    await expect(line(page, "series")).toHaveCount(0);
    expect(await stored(page, book.id)).toMatchObject({ seriesName: null, seriesPosition: null });

    await add(page, "mood").tap();
    await box(page, "mood")
      .getByRole("button", { name: t("books.mood.intense"), exact: true })
      .tap();
    await expect(toast(page)).toContainText(t("edit.added.ambiance"));
    await expect(line(page, "mood")).toContainText(t("books.mood.intense"));

    await add(page, "tags").tap();
    await expect(input(page)).toBeFocused();
    await page.getByTestId("edit-tag-suggestion").filter({ hasText: "SF" }).tap();
    await page.keyboard.type("à relire");
    await leaveField(page, "tap");
    await expect(input(page)).toHaveCount(0);
    await expect(line(page, "tags")).toContainText("SF");
    await expect(line(page, "tags")).toContainText("à relire");
    expect((await stored(page, book.id)).tags).toEqual(["SF", "à relire"]);

    await add(page, "notOwned").tap();
    await expect(page.getByTestId("detail-got-it")).toBeVisible();
    await page.getByTestId("detail-got-it").tap();
    await undoing(page, "Dune");
    await expect(page.getByTestId("detail-got-it")).toBeVisible();
    expect((await stored(page, book.id)).notOwned).toBe(true);

    // Kept without the network, after a reload.
    await page.reload();
    await expect(line(page, "mood")).toContainText(t("books.mood.intense"));
    await expect(line(page, "tags")).toContainText("à relire");
  });

  test("a loan in two taps, its day, its return, each with « Annuler »", async ({ page }) => {
    await signInReady(page);
    const lea = await seedPerson(page, "Léa");
    const book = await seedBareBook(page, "Dune");
    await openOffline(page, book);
    const sheet = page.getByTestId("person-sheet");
    const loan = async () => {
      const { loanedToPersonId, loanedAt } = await stored(page, book.id);
      return [loanedToPersonId, loanedAt];
    };

    await add(page, "loan").tap();
    await sheet.getByTestId("person-sheet-option").filter({ hasText: "Léa" }).tap();
    await expect(page.getByTestId("loan-sheet-since")).toBeVisible();
    expect(await loan()).toEqual([lea.id, parisDateKey()]);

    await page.getByTestId("loan-sheet-since").tap();
    await page.getByTestId("date-sheet-yesterday").tap();
    await expect(page.getByTestId("date-sheet")).toHaveCount(0);
    await expect.poll(loan).toEqual([lea.id, parisDateKey(-1)]);
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(toast(page)).toContainText(t("edit.added.loan"));
    await expect(line(page, "loan")).toContainText("Léa");

    await openField(page, "loan");
    await page.getByTestId("loan-sheet-return").tap();
    await expect(sheet).toHaveCount(0);
    await expect(line(page, "loan")).toHaveCount(0);
    expect(await loan()).toEqual([null, null]);
    await undoing(page, t("edit.removed.loan"));
    await expect(line(page, "loan")).toContainText("Léa");
    expect(await loan()).toEqual([lea.id, parisDateKey(-1)]);
  });

  test("« Lu » by mistake, then « Annuler »: as if nothing had happened", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const book = buildItem({
      type: "book",
      title: "La Peste",
      status: "reading",
      pagesRead: 212,
      pageCount: 300,
    });
    await seedLocal(page, {
      items: [book],
      readingDays: await buildReadingDays(book.id, [{ day: parisDateKey(-1), page: 212 }]),
    });
    await openWork(page, book);
    await page.clock.install();

    await status(page, t("status.read")).tap();
    await expect(toast(page)).toContainText(t("edit.saved.status"));
    await expect(page.getByTestId("finish-date")).toBeVisible();
    expect(await stored(page, book.id)).toMatchObject({
      status: "read",
      finishedOn: parisDateKey(),
    });
    await undoing(page, t("edit.saved.status"));
    await expect(status(page, t("status.reading"))).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("detail-pages")).toBeVisible();
    const before = {
      status: "reading",
      pagesRead: 212,
      finishedOn: null,
      finishDateUnknown: false,
    };
    expect(await stored(page, book.id)).toMatchObject(before);

    // Longer than the toast would have held them.
    await page.clock.fastForward(UNDO_MS);
    const watch = Date.now() + 1_500;
    while (Date.now() < watch) {
      await expect(celebration(page)).toHaveCount(0);
      await page.waitForTimeout(250);
    }
    expect(await outboxIds(page, "achievements")).toEqual([]);
    expect(await storedDays(page, book.id)).toEqual([{ day: parisDateKey(-1), page: 212 }]);

    // Nor on the pages that look for réalisations.
    await page.goto("/");
    await page.goto(`/items/${book.id}`);
    await expect(page.getByTestId("detail-pages")).toBeVisible();
    await expect(celebration(page)).toHaveCount(0);
    expect(await outboxIds(page, "achievements")).toEqual([]);
  });

  test("« Lu », kept: the toast, then the celebration and its réalisation", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page, "La Peste");
    await openWork(page, book);
    await page.clock.install();

    await status(page, t("status.read")).tap();
    await expect(toast(page)).toContainText(t("edit.saved.status"));
    await page.clock.fastForward(UNDO_MS - 1_000);
    await expect(undo(page)).toBeVisible();
    await expect(celebration(page)).toHaveCount(0);
    expect(await outboxIds(page, "achievements")).toEqual([]);
    await page.clock.fastForward(1_000);
    await expect(celebration(page)).toContainText(
      t("celebration.bookRead").replace("{title}", "La Peste"),
    );
    await expect(undo(page)).toHaveCount(0);
    await expect
      .poll(async () => (await outboxIds(page, "achievements")).length)
      .toBeGreaterThan(0);
  });

  test("an old `?edit=1` address opens the page and is cleaned, online and offline", async ({
    page,
  }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    const path = `/items/${book.id}`;
    const opensClean = async () => {
      await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
      await expect(input(page)).toHaveCount(0);
      await expect(page).toHaveURL((url) => url.pathname === path && url.search === "");
    };
    await page.goto(`${path}?edit=1`);
    await opensClean();
    // The worker opens the page offline, from its route's shell.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);
    await page.goto(`${path}?edit=1`);
    await opensClean();
    // Another parameter stays.
    await page.context().setOffline(false);
    await page.goto(`${path}?edit=1&from=e2e`);
    await expect(page).toHaveURL(/\?from=e2e$/u);
  });

  test("« Compléter » opens the page at its top, the « + » line on screen", async ({ page }) => {
    await signInReady(page);
    await page.goto("/lists/books");
    await openQuickAddType(page, "book");
    await fillQuickAdd(page, "Jacaranda");
    await completeQuickAdd(page, await tapQuickAddManualRow(page));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Jacaranda");
    expect(new URL(page.url()).search).toBe("");
    await expect(input(page)).toHaveCount(0);
    await expect(more(page)).toBeVisible();
    await expectOnFirstScreen(page, page.getByTestId("edit-add-line"));
  });

  test("a citation changed, deleted, and brought back each time", async ({ page }) => {
    await signInReady(page);
    const { book, quote } = await seedFullBook(page);
    await openOffline(page, book);
    const field = `quote:${quote.id}`;
    const words = async () => {
      const row = (await storedRow<BookQuote>(page, "bookQuotes", quote.id))!;
      return [row.text, row.page, row.deletedAt === null];
    };
    const before = [quote.text, 112, true];

    await openField(page, field);
    await input(page).first().fill("Le pire est toujours possible.");
    await input(page).nth(1).fill("113");
    await leaveField(page, "tap");
    await expect(box(page, field)).toContainText("Le pire est toujours possible.");
    await expect.poll(words).toEqual(["Le pire est toujours possible.", 113, true]);
    await undoing(page, t("edit.saved.quote"));
    await expect(box(page, field)).toContainText(quote.text);
    expect(await words()).toEqual(before);

    await openField(page, field);
    await page.getByTestId("edit-remove").tap();
    await expect(box(page, field)).toHaveCount(0);
    expect((await words())[2]).toBe(false);
    await undoing(page, t("edit.removed.quote"));
    await expect(box(page, field)).toContainText(quote.text);
    expect(await words()).toEqual(before);
  });

  test("another edition, linked from « + », then undone on both books", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page, "Dune");
    const pocket = await seedBareBook(page, "Dune (poche)");
    await openOffline(page, book);
    const works = async () =>
      Promise.all([book, pocket].map(async ({ id }) => (await stored(page, id)).workId));

    await more(page).tap();
    await add(page, "edition").tap();
    const sheet = page.getByRole("dialog", { name: t("books.editions.link") });
    await sheet.getByRole("button", { name: "Dune (poche)" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(box(page, "edition").getByRole("link", { name: "Dune (poche)" })).toBeVisible();
    const [one, other] = await works();
    expect(one).not.toBeNull();
    expect(other).toBe(one);
    await undoing(page, t("edit.added.edition"));
    await expect(box(page, "edition")).toHaveCount(0);
    await expect(add(page, "edition")).toBeVisible();
    expect(await works()).toEqual([null, null]);
  });

  test("a film: its « + », who recommended it and « Vu »", async ({ page }) => {
    await signInReady(page);
    const lea = await seedPerson(page, "Léa");
    const film = buildItem({
      type: "movie",
      title: "Anatomie d'une chute",
      mediaKind: "film",
      director: "Justine Triet",
      releaseYear: 2023,
    });
    await seedLocal(page, { items: [film] });
    await openOffline(page, film);
    expect((await fieldNames(page)).adds).toEqual(["notes", "recommendedBy", "tags", "saga"]);

    await add(page, "recommendedBy").tap();
    await page.getByTestId("person-sheet-option").filter({ hasText: "Léa" }).tap();
    await expect(page.getByTestId("person-sheet")).toHaveCount(0);
    await expect(box(page, "recommendedBy")).toContainText("Léa");
    expect((await stored(page, film.id)).recommendedByPersonId).toBe(lea.id);
    await undoing(page, t("edit.added.recommendedBy"));
    await expect(add(page, "recommendedBy")).toBeVisible();

    await status(page, t("status.watched")).tap();
    await expect(page.getByTestId("finish-date")).toBeVisible();
    await undoing(page, t("edit.saved.status"));
    expect(await stored(page, film.id)).toMatchObject({ status: "to_watch", watchedAt: null });
  });

  test("a series: an episode without a toast, and its reminder", async ({ page }) => {
    // The headless browser refuses every notification: this one's owner said yes.
    await page.addInitScript(() => {
      Object.defineProperty(Notification, "permission", { get: () => "granted" });
      Notification.requestPermission = () => Promise.resolve("granted");
    });
    await signInReady(page);
    const series = buildItem({
      type: "movie",
      title: "Dark",
      mediaKind: "series",
      status: "in_progress",
    });
    await seedLocal(page, { items: [series] });
    await openOffline(page, series);

    await page.getByRole("button", { name: "Marquer S1E1 vu" }).tap();
    await expect(page.getByRole("button", { name: "Marquer S1E2 vu" })).toBeVisible();
    await expect(undo(page)).toHaveCount(0);

    await more(page).tap();
    await add(page, "reminder").tap();
    const sheet = page.getByTestId("reminder-sheet");
    await expect(sheet.getByTestId("reminder-sheet-on")).toHaveCount(0);
    await sheet.getByTestId("reminder-sheet-date").tap();
    await page.getByTestId("date-sheet-other").tap();
    await page.getByTestId("date-sheet-input").fill(parisDateKey(7));
    await page
      .getByTestId("date-sheet")
      .getByRole("button", { name: t("action.close"), exact: true })
      .tap();
    await expect(page.getByTestId("date-sheet")).toHaveCount(0);
    await expect(sheet.getByTestId("reminder-sheet-on")).toHaveAttribute("aria-checked", "true");
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(line(page, "reminder")).toBeVisible();
    await expect(add(page, "reminder")).toHaveCount(0);
    await undoing(page, t("edit.added.reminder"));
    await expect(line(page, "reminder")).toHaveCount(0);
    await expect(add(page, "reminder")).toBeVisible();
  });

  test("deleted on another device while words are typed: « Restaurer » keeps them", async ({
    page,
  }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openWork(page, book);
    const typed = "Le genre de livre qu'on relit.";
    await typeInField(page, "notes", typed);
    await writeElsewhere(page, book, { deletedAt: new Date().toISOString() });
    await expect.poll(async () => (await stored(page, book.id)).deletedAt).not.toBeNull();
    await expect(input(page)).toHaveValue(typed);
    await expect(input(page)).toBeFocused();

    await leaveField(page, "ok");
    await expect(page.getByTestId("edit-gone")).toBeVisible();
    await page.getByTestId("edit-gone-restore").tap();
    await expect
      .poll(async () => {
        const { deletedAt, notes } = await stored(page, book.id);
        return [deletedAt, notes];
      })
      .toEqual([null, typed]);
    await expect(read(page, "notes")).toHaveText(typed);
  });

  test("deleted on another device: the page says so, and brings it back", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openWork(page, book);
    await writeElsewhere(page, book, { deletedAt: new Date().toISOString() });
    await expect(page.getByTestId("item-gone")).toHaveText(t("edit.gone"));
    await page.getByTestId("edit-gone-restore").tap();
    await expect(read(page, "title")).toHaveText(book.title);

    // Deleted for good and opened later: nothing to say, as for an unknown address.
    await writeElsewhere(page, book, { deletedAt: new Date().toISOString() });
    await expect(page.getByTestId("item-gone")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("item-gone")).toHaveCount(0);
    await expect(page.getByTestId("item-page")).toHaveCount(0);
  });

  test("words a crash left in a book deleted since: « Restaurer », then the words", async ({
    page,
  }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await openWork(page, book);
    await typeInField(page, "notes", "Lu dans le train.");
    await expect
      .poll(() => page.evaluate(() => JSON.stringify(localStorage).includes("Lu dans le train.")))
      .toBe(true);
    await seedLocal(page, { items: [{ ...book, deletedAt: new Date().toISOString() }] });
    const next = await killAndReopen(page);
    await next.getByTestId("edit-gone-restore").tap();
    await expect(next.getByTestId("item-page")).toBeVisible();
    await expect(next.getByTestId("item-page")).toContainText(
      new RegExp(`Lu dans le train\\.|${t("edit.found")}`, "u"),
    );
  });

  test("« Supprimer » goes back to the list, and « Annuler » brings the book back", async ({
    page,
  }) => {
    await signInReady(page);
    const { book } = await seedFullBook(page);
    await openWork(page, book);
    await page.getByTestId("detail-delete").tap();
    await expect(page).toHaveURL(/\/lists\/books$/u);
    await undo(page).tap();
    await expect.poll(async () => (await stored(page, book.id)).deletedAt).toBeNull();
  });
});

test.describe("on a computer, in the split panel", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const panel = (page: Page) => page.getByRole("complementary", { name: t("item.detailPanel") });

  test("the title is edited in the panel, the list follows, then « Ouvrir la fiche »", async ({
    page,
  }) => {
    await signInReady(page);
    const [book, other] = [buildItem({ type: "book", title: "Dune" }), await seedBareBook(page)];
    await seedLocal(page, { items: [book] });
    await page.goto("/lists/books");
    await locators.itemLink(page, "Dune").click();
    await expect(panel(page).getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
    await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText("Dune");

    await typeInField(page, "title", "Dune, tome 1");
    await leaveField(page, "enter");
    await expect(toast(page)).toContainText(t("edit.saved.title"));
    await expect(locators.itemLink(page, "Dune, tome 1")).toBeVisible();

    // Another book opened while a text is open: the words go to the first one.
    await openField(page, "notes");
    await page.keyboard.type("Du sable partout.");
    await locators.itemLink(page, other.title).click();
    await expect(read(page, "title")).toHaveText(other.title);
    await expect.poll(async () => (await stored(page, book.id)).notes).toBe("Du sable partout.");
    expect((await stored(page, other.id)).notes).toBeNull();
    await expect(input(page)).toHaveCount(0);
    await expect(read(page, "title")).toHaveText(other.title);
    await undo(page).click();
    await expect.poll(async () => (await stored(page, book.id)).notes).toBeNull();
    await expect(read(page, "title")).toHaveText(other.title);

    await page.getByTestId("detail-open-page").click();
    await expect(page).toHaveURL(new RegExp(`/items/${other.id}$`, "u"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(other.title);
  });

  test("deleted from another device while it is read in the panel", async ({ page }) => {
    await signInReady(page);
    const book = await seedBareBook(page);
    await page.goto("/lists/books");
    await locators.itemLink(page, book.title).click();
    await expect(panel(page).getByTestId("item-page")).toBeVisible();
    await writeElsewhere(page, book, { deletedAt: new Date().toISOString() });
    await expect(panel(page).getByTestId("item-gone")).toBeVisible();
    await panel(page).getByTestId("edit-gone-restore").click();
    await expect(read(page, "title")).toHaveText(book.title);
    await expect(locators.itemLink(page, book.title)).toBeVisible();
  });
});
