import { expect, test, type Browser, type Page } from "@playwright/test";

import {
  addItem,
  locators,
  openItem,
  openList,
  readLocalItem,
  selectors,
  signIn,
  t,
} from "./list-helpers";
import { seedItems } from "./list-row-helpers";

/**
 * 015 US5 (T1566): réalisations are earned once from what the user logs, celebrated once with
 * the global toast, never taken away when an item is un-marked, never earned again once
 * deleted; a manual one shows in Réalisations and in Fil de vie. Writes are local; routes only
 * change once the write has landed (015 e2e rules).
 */
test.use({ viewport: { width: 390, height: 844 } });

const FIRST_BOOK = t("progression.achievement.rule.books_read_one");
const toast = (page: Page) => page.getByTestId("celebration-toast");
const earnedToast = (title: string) => t("celebration.achievementEarned").replace("{title}", title);
const cards = (page: Page) => page.getByTestId("achievement-card");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
const sheet = (page: Page) => page.getByTestId("achievement-sheet");

type LocalAchievement = {
  id: string;
  origin: string;
  ruleId: string | null;
  threshold: number | null;
  title: string;
  earnedOn: string;
  celebratedAt: string | null;
  deletedAt: string | null;
};

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

/** Every réalisation row on this device, tombstones included. */
function readLocalAchievements(page: Page): Promise<LocalAchievement[]> {
  return page.evaluate(
    () =>
      new Promise<LocalAchievement[]>((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction("achievements", "readonly")
            .objectStore("achievements")
            .getAll();
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result as LocalAchievement[]);
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
}

/** A calendar day `daysAgo` before today in Paris (the réalisation time zone), as YYYY-MM-DD. */
function parisDay(page: Page, daysAgo: number): Promise<string> {
  return page.evaluate((offset) => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const [y, m, d] = today.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! - offset)).toISOString().slice(0, 10);
  }, daysAgo);
}

/** Proves no réalisation celebration shows up for a while (the evaluator runs within ~2 s). */
async function expectNoAchievementCelebrationFor(page: Page, ms: number): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    await expect(
      toast(page).filter({ hasText: t("celebration.achievementEarned").split(" {")[0]! }),
    ).toHaveCount(0);
    await page.waitForTimeout(250);
  }
}

async function setBookStatus(page: Page, status: string): Promise<void> {
  await page.getByTestId("detail-status").getByRole("tab", { name: status }).click();
  await expect(page.getByTestId("detail-status-chip")).toContainText(status.split(" ")[0]!);
}

async function openAchievements(page: Page): Promise<void> {
  await page.goto("/progression/realisations");
  await expect(page.getByTestId("progression-tab-achievements")).toBeVisible();
}

test("first book read: « Premier livre lu » earned once, celebrated once, kept when un-marked", async ({
  page,
}) => {
  await signInReady(page);
  await openAchievements(page);
  await expect(page.getByTestId("progression-achievements-empty")).toHaveText(
    t("progression.achievements.empty"),
  );

  const book = "L'Anomalie";
  await openList(page, "books");
  await addItem(page, "book", book);
  await openItem(page, book);
  await setBookStatus(page, selectors.statusRead);

  // The book's own toast comes first; the réalisation follows it, once.
  await expect(toast(page)).toContainText(earnedToast(FIRST_BOOK), { timeout: 15_000 });
  await toast(page).getByRole("link").click();
  await expect(page).toHaveURL(/\/progression\/realisations\/[^/]+$/);
  await expect(page.getByTestId("achievement-title")).toHaveText(FIRST_BOOK);
  await expect(page.getByTestId("achievement-origin")).toHaveText(
    t("progression.achievement.detail.auto"),
  );
  await expect(page.getByTestId("achievement-linked-row")).toContainText(book);
  // Auto réalisations are read-only, except for deletion.
  await expect(page.getByTestId("achievement-edit")).toHaveCount(0);
  await expect(page.getByTestId("achievement-delete")).toBeVisible();

  // Exactly one row, dated today, remembered as celebrated (so no device replays it).
  const today = await parisDay(page, 0);
  await expect
    .poll(async () => (await readLocalAchievements(page)).filter((row) => row.celebratedAt))
    .toHaveLength(1);
  const [row] = await readLocalAchievements(page);
  expect(row).toMatchObject({
    origin: "auto",
    ruleId: "books_read",
    threshold: 1,
    earnedOn: today,
  });

  // A reload evaluates again at start: nothing new, nothing celebrated.
  await page.reload();
  await expect(page.getByTestId("achievement-title")).toHaveText(FIRST_BOOK);
  await expectNoAchievementCelebrationFor(page, 3_000);
  expect(await readLocalAchievements(page)).toHaveLength(1);

  // Un-marking the book never takes the réalisation away.
  await openList(page, "books");
  await openItem(page, book);
  await setBookStatus(page, selectors.statusReading);
  await expect.poll(async () => (await readLocalItem(page, book))?.status).toBe("reading");
  await openAchievements(page);
  await expect(cards(page)).toHaveCount(1);
  await expect(card(page, FIRST_BOOK).getByTestId("achievement-date")).toHaveText(
    t("date.today").replace(/^./u, (c) => c.toUpperCase()),
  );
  await expect(card(page, FIRST_BOOK).getByTestId("achievement-origin")).toHaveText(
    t("progression.achievement.origin.auto"),
  );
  await page.waitForTimeout(2_500);
  expect(await readLocalAchievements(page)).toEqual([expect.objectContaining({ deletedAt: null })]);
});

test("history older than a week is earned silently, and a deleted réalisation is never earned again", async ({
  page,
}) => {
  await signInReady(page);
  const readOn = await parisDay(page, 10);
  await seedItems(page, [
    {
      type: "book",
      title: "Chanson douce",
      status: "read",
      fieldsUpdatedAt: { read: `${readOn}T10:00:00.000Z` },
    },
  ]);

  // The app start evaluation backfills it, dated the day the book was read, without a toast.
  await openAchievements(page);
  await expect(card(page, FIRST_BOOK)).toBeVisible({ timeout: 10_000 });
  await expectNoAchievementCelebrationFor(page, 2_500);
  expect(await readLocalAchievements(page)).toEqual([
    expect.objectContaining({ earnedOn: readOn, celebratedAt: null }),
  ]);

  // Delete, undo, delete again.
  await card(page, FIRST_BOOK).click();
  await expect(page.getByTestId("achievement-title")).toHaveText(FIRST_BOOK);
  await page.getByTestId("achievement-delete").click();
  await expect(page.getByTestId("achievement-gone")).toHaveText(
    t("progression.achievement.detail.deleted"),
  );
  await page.getByTestId("achievement-undo").click();
  await expect(page.getByTestId("achievement-title")).toHaveText(FIRST_BOOK);
  await page.getByTestId("achievement-delete").click();
  await expect(page.getByTestId("achievement-gone")).toBeVisible();
  await expect
    .poll(async () => (await readLocalAchievements(page))[0]?.deletedAt ?? null)
    .not.toBeNull();

  // Reloading re-evaluates: the tombstone keeps the id, so it never comes back.
  await openAchievements(page);
  await expect(page.getByTestId("progression-achievements-empty")).toBeVisible();
  await page.waitForTimeout(2_500);
  await expect(cards(page)).toHaveCount(0);
  const rows = await readLocalAchievements(page);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.deletedAt).not.toBeNull();
});

test("a manual réalisation is editable and shows in Fil de vie under « Réalisations »", async ({
  page,
}) => {
  await signInReady(page);
  await openAchievements(page);
  await page.getByTestId("achievement-add-empty").click();

  const title = "Premier semi-marathon";
  const earnedOn = await parisDay(page, 40);
  await sheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await sheet(page).getByLabel(t("progression.achievement.field.date")).fill(earnedOn);
  await sheet(page)
    .getByLabel(t("progression.achievement.field.body"))
    .fill("21 km sous la pluie, et le sourire à l'arrivée.");
  await sheet(page).getByTestId("achievement-submit").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(card(page, title)).toBeVisible();
  await expect(card(page, title).getByTestId("achievement-origin")).toHaveText(
    t("progression.achievement.origin.manual"),
  );

  // Manual réalisations can be edited.
  await card(page, title).click();
  await expect(page.getByTestId("achievement-body")).toContainText("21 km sous la pluie");
  await page.getByTestId("achievement-edit").click();
  const renamed = "Premier semi-marathon de Paris";
  await sheet(page).getByLabel(t("field.title"), { exact: true }).fill(renamed);
  await sheet(page).getByTestId("achievement-submit").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("achievement-title")).toHaveText(renamed);
  await expect(page.getByTestId("achievement-save-status")).toHaveText(t("memories.saved"));

  // Fil de vie: the « Réalisations » chip, then its month; the entry opens the detail.
  await page.goto("/souvenirs");
  await expect(page.getByTestId("timeline-filters")).toBeVisible();
  await page.getByTestId("timeline-filter-achievements").click();
  await expect(page.getByTestId("timeline-filter-achievements")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto(`/souvenirs?month=${earnedOn.slice(0, 7)}`);
  await expect(page.getByTestId("timeline-period")).toHaveAttribute(
    "data-start",
    `${earnedOn.slice(0, 7)}-01`,
  );
  const entry = page.getByTestId("timeline-entry").filter({ hasText: renamed });
  await expect(entry).toBeVisible();
  await expect(entry.getByTestId("timeline-entry-kind")).toHaveText(
    t("memories.timeline.kind.achievement"),
  );
  await expect(page.locator(`[data-testid=timeline-day][data-date="${earnedOn}"]`)).toBeVisible();
  await entry.getByTestId("timeline-entry-link").click();
  await expect(page).toHaveURL(/\/progression\/realisations\/[^/]+$/);
  await expect(page.getByTestId("achievement-title")).toHaveText(renamed);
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

test("a réalisation received through sync is the same row and never celebrates", async ({
  page,
  browser,
}) => {
  await signInReady(page);
  const book = "Veiller sur elle";
  await addItem(page, "book", book);
  await openItem(page, book);
  await setBookStatus(page, selectors.statusRead);
  await expect(toast(page)).toContainText(earnedToast(FIRST_BOOK), { timeout: 15_000 });
  const [earned] = await readLocalAchievements(page);

  // Another device pulls the book and the réalisation: one row, same id, no toast there.
  const other = await openSecondDevice(browser, page);
  await expect(async () => {
    await other.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect((await readLocalAchievements(other)).map((row) => row.id)).toEqual([earned!.id]);
  }).toPass({ timeout: 30_000 });
  await openAchievements(other);
  await expect(card(other, FIRST_BOOK)).toBeVisible();
  await expectNoAchievementCelebrationFor(other, 3_000);
  expect(await readLocalAchievements(other)).toHaveLength(1);
  await other.context().close();
});
