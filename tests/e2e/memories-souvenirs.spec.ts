import { expect, test, type Browser, type Page } from "@playwright/test";

import { leaveField, openField, typeInField } from "./direct-edit-helpers";
import { signIn, t } from "./list-helpers";
import { addSouvenirPlace, linkChip } from "./people-places-helpers";

/**
 * 015 US1 (T1528): capture and browse souvenirs, offline first. Writes land in IndexedDB and
 * the UI never waits for the network; routes are only changed while online (015 e2e rules).
 */

const SYNC_WITHIN_MS = 15_000;

const sheet = (page: Page) => page.getByTestId("souvenir-sheet");
const cards = (page: Page) => page.getByTestId("souvenir-card");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

async function openListTab(page: Page): Promise<void> {
  await page.goto("/souvenirs/liste");
  await expect(page.getByRole("heading", { name: t("memories.title"), level: 1 })).toBeVisible();
}

async function openCreateSheet(page: Page): Promise<void> {
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole("heading", { name: t("memories.sheet.new") })).toBeVisible();
}

type SouvenirFields = {
  title: string;
  date?: string;
  mood?: string;
  place?: string;
  body?: string;
  favourite?: boolean;
};

async function fillSheet(page: Page, fields: Partial<SouvenirFields>): Promise<void> {
  const form = sheet(page);
  if (fields.title !== undefined) {
    await form.getByLabel(t("field.title"), { exact: true }).fill(fields.title);
  }
  if (fields.date) await form.getByLabel(t("memories.field.date")).fill(fields.date);
  if (fields.mood) await form.getByRole("button", { name: fields.mood, exact: true }).click();
  // 017: the place is a Lieu picked in « Où » (created on the spot, offline included).
  if (fields.place) await addSouvenirPlace(page, form, fields.place);
  if (fields.body) await form.getByLabel(t("memories.field.body")).fill(fields.body);
  if (fields.favourite) await form.getByTestId("souvenir-favourite-toggle").click();
}

/** Submits and waits for the sheet to close: it closes only after the local write. */
async function submitSheet(page: Page): Promise<void> {
  await sheet(page).getByTestId("souvenir-submit").click();
  await expect(sheet(page)).toHaveCount(0);
}

async function addSouvenir(page: Page, fields: SouvenirFields): Promise<void> {
  await openCreateSheet(page);
  await fillSheet(page, fields);
  await submitSheet(page);
  await expect(card(page, fields.title)).toBeVisible();
}

async function openSecondDevice(browser: Browser, signedIn: Page): Promise<Page> {
  const context = await browser.newContext({
    storageState: await signedIn.context().storageState(),
  });
  return context.newPage();
}

test.describe("Souvenirs", () => {
  test("captures souvenirs offline, newest first, and keeps them after reload", async ({
    page,
    browser,
  }) => {
    await signInReady(page);
    await openListTab(page);
    await expect(page.getByTestId("memories-list-empty")).toHaveText(t("memories.list.empty"));

    await page.context().setOffline(true);

    // A title made only of spaces is refused and nothing is saved (US1 AS5).
    await openCreateSheet(page);
    await fillSheet(page, { title: "    " });
    await sheet(page).getByTestId("souvenir-submit").click();
    await expect(sheet(page).getByRole("alert")).toHaveText(t("validation.titleRequired"));
    await sheet(page)
      .getByRole("button", { name: t("action.close") })
      .click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);

    // A backdated souvenir with every field (US1 AS2).
    await addSouvenir(page, {
      title: "Week-end à Biarritz",
      date: "2024-06-01",
      mood: t("books.mood.joyeux"),
      place: "Biarritz",
      body: "On a ri toute l'après-midi.",
      favourite: true,
    });
    const biarritz = card(page, "Week-end à Biarritz");
    await expect(biarritz.getByTestId("souvenir-date")).toHaveText("1er juin 2024");
    await expect(biarritz.getByTestId("souvenir-mood")).toHaveText(t("books.mood.joyeux"));
    await expect(linkChip(biarritz, "Biarritz")).toBeVisible();
    await expect(biarritz.getByTestId("souvenir-body")).toHaveText("On a ri toute l'après-midi.");
    await expect(biarritz.getByTestId("souvenir-favourite")).toBeVisible();

    // A title-only souvenir is dated today and lands on top (US1 AS1, AS4).
    await addSouvenir(page, { title: "Concert au Zénith" });
    const concert = card(page, "Concert au Zénith");
    await expect(concert.getByTestId("souvenir-date")).toHaveText("Aujourd'hui");
    await expect(cards(page).first()).toContainText("Concert au Zénith");
    await expect(page.getByTestId("souvenir-count")).toHaveText("2 souvenirs");

    // Favourites filter.
    await page.getByTestId("souvenir-filter-favourites").click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("Week-end à Biarritz");
    await page.getByTestId("souvenir-filter-favourites").click();
    await expect(cards(page)).toHaveCount(2);

    // Still offline: the cached shell reloads and IndexedDB still has both.
    await page.reload();
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("Concert au Zénith");
    await expect(cards(page).nth(1)).toContainText("Week-end à Biarritz");
    await page.context().setOffline(false);

    // Synced in the background: a second device sees both.
    const other = await openSecondDevice(browser, page);
    await expect(async () => {
      await openListTab(other);
      await expect(cards(other)).toHaveCount(2, { timeout: 1_000 });
    }).toPass({ timeout: SYNC_WITHIN_MS });

    // Global search finds souvenirs by place, accents ignored (FR-006).
    await other.goto("/search");
    await other.getByPlaceholder(t("search.placeholder")).fill("biarritz");
    await other.getByPlaceholder(t("search.placeholder")).press("Enter");
    const result = other.getByTestId("search-souvenirs").getByRole("listitem");
    await expect(result).toHaveCount(1);
    await expect(result).toContainText("Week-end à Biarritz");
    await expect(result).toContainText(t("memories.search.kind"));
    await other.context().close();
  });

  test("edits and deletes a souvenir offline, with undo", async ({ page }) => {
    await signInReady(page);
    await openListTab(page);
    await addSouvenir(page, { title: "Pique-nique" });

    // Open the detail as a document once online, so the service worker can serve it offline.
    const href = await card(page, "Pique-nique").getAttribute("href");
    expect(href).toMatch(/^\/souvenirs\/[0-9a-f-]{36}$/);
    await page.goto(href!);
    await expect(page.getByRole("heading", { name: "Pique-nique", level: 1 })).toBeVisible();

    await page.context().setOffline(true);

    // 028: edited where it is read, each field saved when it is left.
    await typeInField(page, "title", "Pique-nique au parc");
    await leaveField(page, "enter");
    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.saved.title"));
    await typeInField(page, "body", "Du soleil et des cerises.");
    await leaveField(page, "ok");
    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.added.body"));
    await (
      await openField(page, "mood")
    )
      .getByRole("button", { name: t("books.mood.apaisant"), exact: true })
      .click();
    await expect(page.getByTestId("undo-toast")).toContainText(t("edit.added.mood"));
    await expect(
      page.getByRole("heading", { name: "Pique-nique au parc", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));
    await expect(page.getByTestId("souvenir-body")).toHaveText("Du soleil et des cerises.");

    // Delete, then undo from the toast.
    await page.getByTestId("souvenir-delete").click();
    await expect(page.getByRole("status").filter({ hasText: t("memories.deleted") })).toBeVisible();
    await expect(page.getByTestId("souvenir-gone")).toBeVisible();
    await page.getByTestId("undo-toast-action").click();
    await expect(
      page.getByRole("heading", { name: "Pique-nique au parc", level: 1 }),
    ).toBeVisible();

    // Reload, still offline: the edit is in IndexedDB.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Pique-nique au parc", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("souvenir-mood")).toHaveText(t("books.mood.apaisant"));

    // Delete for good: once the undo window has passed, it stays deleted after a reload.
    await page.getByTestId("souvenir-delete").click();
    await expect(page.getByTestId("undo-toast")).toContainText(t("memories.deleted"));
    await expect(page.getByTestId("undo-toast")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId("souvenir-gone")).toHaveText(t("memories.detail.notFound"));
    await page.reload();
    await expect(page.getByTestId("souvenir-gone")).toHaveText(t("memories.detail.notFound"));

    await page.context().setOffline(false);
    await openListTab(page);
    await expect(page.getByTestId("memories-list-empty")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  test("coming back online keeps the page and the souvenir being typed", async ({ page }) => {
    await signInReady(page);
    await openListTab(page);

    await page.context().setOffline(true);
    await openCreateSheet(page);
    await fillSheet(page, { title: "Dans le métro" });
    await page.evaluate(() => {
      (window as Window & { samePage?: boolean }).samePage = true;
    });

    // The app answers « online » with a background sync. A reload on reconnect (Serwist's
    // `reloadOnOnline` default) would be requested before it and drop the open sheet.
    const synced = page.waitForResponse((response) =>
      new URL(response.url()).pathname.startsWith("/api/sync/"),
    );
    await page.context().setOffline(false);
    await synced;

    await expect(sheet(page).getByLabel(t("field.title"), { exact: true })).toHaveValue(
      "Dans le métro",
    );
    await fillSheet(page, { place: "Ligne 4" });
    await submitSheet(page);
    await expect(linkChip(card(page, "Dans le métro"), "Ligne 4")).toBeVisible();
    expect(
      await page.evaluate(() => (window as Window & { samePage?: boolean }).samePage ?? false),
    ).toBe(true);
  });
});

/** 015 T1526: « Liés » with « Créer un souvenir » on a plant (shared 016 LinkedSection). */
test("a plant's Liés: « Créer un souvenir » links it, and the souvenir shows there", async ({
  page,
}) => {
  await signInReady(page);
  await page.goto("/plants");
  await page.getByTestId("plant-quick-add-input").fill("Citronnier");
  await page.getByTestId("plant-quick-add-submit").click();
  await page.getByRole("link", { name: "Citronnier" }).click();
  await expect(page.getByTestId("plant-detail")).toBeVisible();

  const linked = page.getByTestId("detail-linked");
  await expect(linked.getByTestId("linked-row")).toHaveCount(0);
  await linked.getByTestId("detail-create-souvenir").click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText("Citronnier");
  await fillSheet(page, { title: "Premières fleurs du citronnier" });
  await submitSheet(page);
  await expect(linked.getByTestId("linked-row")).toHaveText([/Premières fleurs du citronnier/]);

  // The souvenir links back to the plant.
  await linked.getByTestId("linked-row").click();
  await expect(page).toHaveURL(/\/souvenirs\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("souvenir-linked")).toContainText("Citronnier");
});
