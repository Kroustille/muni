import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  addItem,
  closeQuickAdd,
  fillQuickAdd,
  itemTitle,
  locators,
  openItem,
  openList,
  openQuickAddType,
  quickAdd,
  readLocalItem,
  selectors,
  signIn,
  t,
  tapQuickAddManualRow,
} from "./list-helpers";
import { fieldBox, leaveField, openField } from "./direct-edit-helpers";
import { openListTab, row, seedItems, swipeRow } from "./list-row-helpers";
import { buildItem, seedLocal } from "./today-helpers";

/**
 * 016 US8 (T1683): discreet celebrations. One toast per local single-item finish, gone after
 * 4 s, never replayed in the session; nothing for changes received through sync; fade only
 * with reduced motion. (The daily quote of T1683 belongs to the Aujourd'hui spec.)
 */
test.use({ viewport: { width: 390, height: 844 } });

// Tests that wait for a toast to go install the page's clock: it runs as usual, and `fastForward`
// skips the time the toast stays.
const VISIBLE_MS = 4_000;
const UNDO_MS = 5_000;

const toast = (page: Page) => page.getByTestId("celebration-toast");
const bookRead = (title: string) => t("celebration.bookRead").replace("{title}", title);

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

async function openBook(page: Page, title: string): Promise<void> {
  await openList(page, "books");
  await openItem(page, title);
}

/**
 * The status tabs of the fiche. Its « Annuler » comes first (028 FR-018): what the change earned
 * shows once that toast is gone.
 */
async function setDetailStatus(page: Page, label: string): Promise<void> {
  await page.getByTestId("detail-status").getByRole("tab", { name: label }).click();
  await expect(page.getByTestId("detail-status-chip")).toContainText(label.split(" ")[0]!);
  const undo = page.getByTestId("undo-toast");
  await expect(undo).toContainText(t("edit.saved.status"));
  await page.clock.fastForward(UNDO_MS - 1_000);
  await expect(undo).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  await page.clock.fastForward(1_000);
  await expect(undo).toHaveCount(0);
}

/** Proves nothing shows up for a while (a celebration would appear within a few ms). */
async function expectNoCelebrationFor(page: Page, ms = 1_500): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    await expect(toast(page)).toHaveCount(0);
    await page.waitForTimeout(250);
  }
}

test("marking a book Lu from its detail: one calm toast, gone after 4 s, never replayed", async ({
  page,
}) => {
  await signInReady(page);
  await page.clock.install();
  await seedItems(page, [{ type: "book", title: "L'Anomalie", status: "to_read" }]);
  await openBook(page, "L'Anomalie");

  await setDetailStatus(page, selectors.statusRead);
  await expect(toast(page)).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: bookRead("L'Anomalie") })).toBeVisible();
  await expect(toast(page)).toHaveAttribute("data-state", "shown");

  // Polite and calm: no focus taken, fades and rises, above the bottom bar and its +.
  await expect(toast(page).locator(":focus")).toHaveCount(0);
  expect(await toast(page).evaluate((el) => getComputedStyle(el).animationName)).toBe(
    "celebration-rise-in",
  );
  const toastBox = (await toast(page).boundingBox())!;
  const navBox = (await page.getByRole("navigation", { name: t("nav.bottom") }).boundingBox())!;
  expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(navBox.y);

  // (The « Premier livre lu » réalisation of 015 US5 follows it in the queue.)
  await page.clock.fastForward(VISIBLE_MS - 1_000);
  await expect(toast(page).filter({ hasText: bookRead("L'Anomalie") })).toHaveAttribute(
    "data-state",
    "shown",
  );
  await page.clock.fastForward(1_000);
  await expect(toast(page).filter({ hasText: bookRead("L'Anomalie") })).toHaveCount(0);

  await page.reload();
  await expect(itemTitle(page)).toHaveText("L'Anomalie");
  await expectNoCelebrationFor(page);

  // Same session: un-marking and marking again does not celebrate twice.
  await setDetailStatus(page, selectors.statusReading);
  await setDetailStatus(page, selectors.statusRead);
  await expectNoCelebrationFor(page);
});

test("quick-add status choice: the toast waits for the sheet, then a tap opens the book", async ({
  page,
}) => {
  await signInReady(page);
  await openQuickAddType(page, "book");
  await fillQuickAdd(page, "Jacaranda");
  const added = await tapQuickAddManualRow(page);
  await quickAdd.status(added, "read").click();
  await expect(quickAdd.status(added, "read")).toHaveAttribute("aria-selected", "true");
  await expectNoCelebrationFor(page, 1_000);

  await closeQuickAdd(page);
  await expect(toast(page)).toContainText(bookRead("Jacaranda"));
  await toast(page).getByRole("link").click();
  await expect(page).toHaveURL(/\/items\/[^/?]+$/);
  await expect(itemTitle(page)).toHaveText("Jacaranda");
  await expect(toast(page).filter({ hasText: bookRead("Jacaranda") })).toHaveCount(0);
});

/**
 * A text open on the fiche hides the tab bar. The toast must neither cover its words nor its
 * « OK », which a pointer resting on the toast would also keep there for good (CI flake of
 * movies-recommendations, 2026-12-10, on the form of the time).
 */
for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
]) {
  test(`a text open at ${viewport.width} px: the toast covers neither its words nor OK`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signInReady(page);
    await openQuickAddType(page, "movie");
    await fillQuickAdd(page, "Paterson");
    const added = await tapQuickAddManualRow(page);
    await quickAdd.status(added, "watched").click();
    await expect(quickAdd.status(added, "watched")).toHaveAttribute("aria-selected", "true");
    // « Compléter » closes the sheet: the waiting « film vu » toast shows over the fiche.
    await quickAdd.complete(added).click();
    await expect(toast(page)).toContainText(
      t("celebration.filmWatched").replace("{title}", "Paterson"),
    );
    const input = await openField(page, "notes");
    await page.keyboard.type("Un bus, un carnet.");
    await expect(toast(page)).toHaveAttribute("data-state", "shown");
    await toast(page).evaluate((el) =>
      Promise.all(el.getAnimations().map((animation) => animation.finished)),
    );

    // Where a tap on the words or on « OK » lands is there, not the toast.
    const ok = fieldBox(page, "notes").getByTestId("edit-ok");
    for (const target of [input, ok]) {
      const takesItsTap = await target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return hit !== null && element.contains(hit);
      });
      expect(takesItsTap).toBe(true);
    }
    await expect(toast(page)).toHaveAttribute("data-state", "shown");

    await leaveField(page, "ok");
    await expect(page.getByTestId("detail-impressions")).toContainText("Un bus, un carnet.");
  });
}

test("a swipe celebrates once its undo toast is gone; Annuler means no celebration", async ({
  page,
}) => {
  await signInReady(page);
  await page.clock.install();
  await seedItems(page, [
    { type: "book", title: "Dune", status: "reading" },
    { type: "book", title: "Chanson douce", status: "reading" },
  ]);
  await page.goto("/lists/books");
  await openListTab(page, "reading");

  await swipeRow(row(page, "Dune"), "right");
  const undo = page.getByRole("status").filter({ hasText: "« Dune » : Lu" });
  await expect(undo).toBeVisible();
  await expect(toast(page)).toHaveCount(0);
  await page.getByRole("button", { name: t("action.cancel"), exact: true }).click();
  await expect(row(page, "Dune")).toBeVisible();
  // Longer than its toast would have stayed.
  await page.clock.fastForward(UNDO_MS);
  await expectNoCelebrationFor(page);

  await swipeRow(row(page, "Chanson douce"), "right");
  await expect(
    page.getByRole("status").filter({ hasText: "« Chanson douce » : Lu" }),
  ).toBeVisible();
  await page.clock.fastForward(UNDO_MS - 1_000);
  await expect(toast(page)).toHaveCount(0);
  await page.clock.fastForward(1_000);
  await expect(toast(page)).toContainText(bookRead("Chanson douce"));
});

/**
 * Records every state the celebration toast takes (`shown`, `leaving`, gone) with its text and
 * time, so a flash of a few frames is caught even when it is over before an assertion looks.
 */
async function recordToastStates(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: { state: string; text: string; at: number }[] = [];
    (window as Window & { toastStates?: typeof log }).toastStates = log;
    let last = "gone";
    const record = () => {
      const el = document.querySelector("[data-testid=celebration-toast]");
      const state = el?.getAttribute("data-state") ?? "gone";
      if (state === last) return;
      last = state;
      log.push({ state, text: el?.textContent ?? "", at: performance.now() });
    };
    new MutationObserver(record).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state", "data-testid"],
    });
  });
}

const toastStates = (page: Page) =>
  page.evaluate(
    () =>
      (window as Window & { toastStates?: { state: string; text: string; at: number }[] })
        .toastStates ?? [],
  );

/**
 * The change answers with its « Annuler » toast; the celebration it earned must wait for that
 * toast without any flash (not even a fade-out), then show once, whole.
 */
async function expectWaitsForUndoThenShowsOnce(
  page: Page,
  undoText: string,
  celebrationText: string,
): Promise<void> {
  const undo = page.getByRole("status").filter({ hasText: undoText });
  await expect(undo).toBeVisible();
  await page.clock.fastForward(UNDO_MS - 1_000);
  await expect(undo).toBeVisible();
  await page.clock.fastForward(1_000);
  await expect(undo).toHaveCount(0);
  const undoGoneAt = await page.evaluate(() => performance.now());
  const celebration = toast(page).filter({ hasText: celebrationText });
  await expect(celebration).toHaveAttribute("data-state", "shown");
  await page.clock.fastForward(VISIBLE_MS);
  await expect(celebration).toHaveCount(0);

  const states = await toastStates(page);
  // Nothing at all while the undo toast owned the bottom of the screen…
  expect(states.filter(({ at }) => at < undoGoneAt - 1_000)).toEqual([]);
  // …then the celebration shows once.
  const shown = states.filter(
    ({ state, text }) => state === "shown" && text.includes(celebrationText),
  );
  expect(shown).toHaveLength(1);
}

test("a book swiped to Lu: the celebration waits for its undo toast without flashing", async ({
  page,
}) => {
  await signInReady(page);
  await page.clock.install();
  await seedItems(page, [{ type: "book", title: "Le Lambeau", status: "reading" }]);
  await page.goto("/lists/books");
  await openListTab(page, "reading");
  await recordToastStates(page);

  await swipeRow(row(page, "Le Lambeau"), "right");
  await expectWaitsForUndoThenShowsOnce(page, "« Le Lambeau » : Lu", bookRead("Le Lambeau"));
});

test("an idea marked réalisée: the celebration waits for its undo toast without flashing", async ({
  page,
}) => {
  await signInReady(page);
  const idea = buildItem({
    type: "idea",
    title: "Planter un figuier",
    notes: "Planter un figuier",
    status: "open",
  });
  await seedLocal(page, { items: [idea] });
  await page.clock.install();
  await page.goto(`/items/${idea.id}`);
  await expect(page.getByTestId("idea-realize")).toBeVisible();
  await recordToastStates(page);

  await page.getByTestId("idea-realize").click();
  await expectWaitsForUndoThenShowsOnce(
    page,
    "« Planter un figuier »",
    t("celebration.ideaRealized").replace("{title}", "Planter un figuier"),
  );
});

async function openSecondDevice(browser: Browser, signedIn: Page): Promise<Page> {
  const context = await browser.newContext({
    storageState: await signedIn.context().storageState(),
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(locators.quickAddButton(page)).toBeVisible();
  return page;
}

test("a status received through sync never celebrates", async ({ page, browser }) => {
  await signInReady(page);
  await page.clock.install();
  await addItem(page, "book", "Veiller sur elle");
  const other = await openSecondDevice(browser, page);
  await expect(async () => {
    await openList(other, "books");
    await expect(locators.itemLink(other, "Veiller sur elle")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  // The other device finishes the book: a local action there, so it celebrates there.
  await openItem(other, "Veiller sur elle");
  await other.clock.install();
  await setDetailStatus(other, selectors.statusRead);
  await expect(toast(other)).toContainText(bookRead("Veiller sur elle"));

  // This device pulls the change: no celebration.
  await page.goto("/lists/books");
  await expect(async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect((await readLocalItem(page, "Veiller sur elle"))?.status).toBe("read");
  }).toPass({ timeout: 20_000 });
  await expectNoCelebrationFor(page, 2_000);
  await other.context().close();
});

test("reduced motion: the toast fades without moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signInReady(page);
  await page.clock.install();
  await seedItems(page, [{ type: "book", title: "Le Consentement", status: "reading" }]);
  await openBook(page, "Le Consentement");

  await setDetailStatus(page, selectors.statusRead);
  await expect(toast(page)).toHaveCount(1);
  const motion = await toast(page).evaluate((el) => {
    const style = getComputedStyle(el);
    return { name: style.animationName, transform: style.transform };
  });
  expect(motion).toEqual({ name: "celebration-fade-in", transform: "none" });
});

test("the book that reaches the year's reading goal says so", async ({ page }) => {
  await signInReady(page);
  await page.clock.install();
  const year = new Date().getFullYear();
  await seedItems(page, [
    {
      type: "book",
      title: "Premier de l'année",
      status: "read",
      fieldsUpdatedAt: { read: new Date().toISOString() },
    },
    { type: "book", title: "Kiffe kiffe demain", status: "reading" },
  ]);
  await page.goto("/books/insights");
  await page.getByLabel(t("books.insights.goal.target")).fill("2");
  await page.getByRole("button", { name: selectors.actionSave, exact: true }).click();
  // Once saved, the line keeps the saved goal whatever is typed next: the write has landed.
  await page.getByLabel(t("books.insights.goal.target")).fill("3");
  await expect(page.getByText("1 / 2")).toBeVisible();

  await openBook(page, "Kiffe kiffe demain");
  await setDetailStatus(page, selectors.statusRead);
  await expect(toast(page)).toContainText(bookRead("Kiffe kiffe demain"));
  await expect(toast(page)).toContainText(
    t("celebration.line.bookGoal_other").replace("{count}", "2").replace("{year}", String(year)),
  );
});
