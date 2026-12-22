import { expect, test, type Page } from "@playwright/test";

import {
  addItem,
  editItem,
  locators,
  openItem,
  openList,
  ratingStarName,
  saveItem,
  selectors,
  signIn,
  t,
} from "./list-helpers";
import { closePicker } from "./people-places-helpers";

/**
 * 016 US6 (T1669): the item detail reads before it edits. Single-field writes happen in read
 * mode; « Modifier » opens `?edit=1`; Liés shows 015 souvenirs both ways.
 */

const hero = (page: Page) => page.getByTestId("detail-hero");
const statusChip = (page: Page) => page.getByTestId("detail-status-chip");
const linked = (page: Page) => page.getByTestId("detail-linked");
const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");
const picker = (page: Page) => page.getByTestId("link-picker");

/** Signs in and waits for the service worker, so later reloads do not race its activation. */
async function signInReady(page: Page): Promise<void> {
  await signIn(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
}

async function openBook(page: Page, title: string): Promise<void> {
  await openList(page, "books");
  await openItem(page, title);
}

async function addQuote(page: Page, text: string, pageNumber: string): Promise<void> {
  await page.getByTestId("detail-add-quote").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel(t("detail.quotes.text")).fill(text);
  await sheet.getByLabel(t("books.quotes.page")).fill(pageNumber);
  await sheet.getByRole("button", { name: t("action.add"), exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** Creates an unlinked souvenir from the Souvenirs tab (015 sheet). */
async function addSouvenir(page: Page, title: string, body: string): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await souvenirSheet(page).getByLabel(t("memories.field.body")).fill(body);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
}

test.describe("item detail at 390×844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("SC-012: a read book with notes and quotes keeps its hero in the first viewport; a star tap saves", async ({
    page,
  }) => {
    await signInReady(page);
    const title = "L'Anomalie";
    await addItem(page, "book", title);
    await openBook(page, title);

    await editItem(page);
    await page.getByLabel(t("field.author")).fill("Hervé Le Tellier");
    await page.getByLabel(t("field.status")).selectOption({ label: selectors.statusRead });
    await page
      .getByLabel(selectors.fieldNotes)
      .fill("Le genre de livre qu'on finit à 2 h du matin, impossible de le lâcher.");
    await saveItem(page);
    for (const [quote, at] of [
      ["Le pire n'est jamais certain.", "112"],
      ["Tout ce qui peut arriver arrivera.", "48"],
      ["On ne choisit pas ses doubles.", "201"],
    ]) {
      await addQuote(page, quote, at);
    }
    await expect(page.getByTestId("detail-quotes").locator("blockquote")).toHaveCount(3);
    await expect(page.getByTestId("detail-impressions")).toContainText("2 h du matin");

    await page.reload();
    await expect(page.getByTestId("detail-title")).toHaveText(title);
    for (const part of [
      hero(page).locator(":scope > span").first(),
      page.getByTestId("detail-title"),
      statusChip(page),
      page.getByTestId("detail-stars"),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    await expect(hero(page)).toContainText("Hervé Le Tellier");
    await expect(statusChip(page)).toContainText(t("status.read").split(" ")[0]!);

    // « Ta note » is a radio group (R15): arrows move the choice, the chosen star is checked.
    const fourStars = (scope: Page) =>
      scope
        .getByTestId("detail-stars")
        .getByRole("radiogroup", { name: t("field.rating") })
        .getByRole("radio", { name: ratingStarName(4), exact: true });
    await fourStars(page).click();
    await expect(fourStars(page)).toBeChecked();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: ratingStarName(3), exact: true })).toBeChecked();
    await expect(page.getByRole("radio", { name: ratingStarName(3), exact: true })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(fourStars(page)).toBeChecked();
    await page.reload();
    await expect(fourStars(page)).toBeChecked();
  });

  test("status and pages read save from read mode, offline included", async ({ page, context }) => {
    await signInReady(page);
    const title = "Veiller sur elle";
    await addItem(page, "book", title);
    await openBook(page, title);

    await context.setOffline(true);
    await page
      .getByTestId("detail-status")
      .getByRole("tab", { name: selectors.statusReading })
      .click();
    await expect(statusChip(page)).toContainText(selectors.statusReading);
    const stepper = page.getByTestId("detail-pages");
    await stepper.getByRole("button", { name: t("detail.pages.more") }).click();
    await expect(stepper.getByLabel(t("books.pagesRead"))).toHaveValue("1");
    await stepper.getByLabel(t("books.pagesRead")).fill("212");
    await stepper.getByLabel(t("books.pagesRead")).press("Enter");
    await expect(statusChip(page)).toContainText("p. 212");
    await context.setOffline(false);

    await page.reload();
    await expect(statusChip(page)).toContainText("p. 212");
    await expect(page).not.toHaveURL(/[?&]edit=1/);
  });

  test("Modifier opens ?edit=1 without the bottom bar; Enregistrer returns to read mode", async ({
    page,
  }) => {
    await signInReady(page);
    const title = "Yoga";
    await addItem(page, "book", title);
    await openBook(page, title);
    await expect(page.locator("[data-testid=nav-quick-add]:visible")).toHaveCount(1);

    await editItem(page);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(page.locator("[data-testid=nav-quick-add]")).toHaveCount(0);
    await page.getByLabel(t("field.author")).fill("Emmanuel Carrère");
    await saveItem(page);

    await expect(page.getByTestId("detail-edit")).toBeVisible();
    await expect(hero(page)).toContainText("Emmanuel Carrère");
    await expect(page.locator("[data-testid=nav-quick-add]:visible")).toHaveCount(1);
  });

  test("leaving unsaved edits asks « Abandonner les modifications ? »", async ({ page }) => {
    await signInReady(page);
    const title = "Les Années";
    await addItem(page, "book", title);
    await openBook(page, title);

    // Nothing changed: Annuler leaves straight away.
    await editItem(page);
    await page
      .getByTestId("detail-edit-bar")
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(page).not.toHaveURL(/[?&]edit=1/);
    await expect(page.getByTestId("detail-discard-sheet")).toHaveCount(0);

    await editItem(page);
    await page.getByLabel(t("field.author")).fill("Annie Ernaux");
    await page
      .getByTestId("detail-edit-bar")
      .getByRole("button", { name: t("action.cancel") })
      .click();
    const guard = page.getByTestId("detail-discard-sheet");
    await expect(guard).toBeVisible();
    await expect(guard).toContainText(t("detail.discard.title"));
    await guard.getByRole("button", { name: t("detail.discard.keep") }).click();
    await expect(guard).toHaveCount(0);
    await expect(page.getByLabel(t("field.author"))).toHaveValue("Annie Ernaux");

    // Browser back asks too, and keeps the edit entry in the history.
    await page.goBack();
    await expect(guard).toBeVisible();
    await expect(page).toHaveURL(/[?&]edit=1/);
    await guard.getByRole("button", { name: t("detail.discard.confirm"), exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]edit=1/);
    await expect(page.getByTestId("detail-edit")).toBeVisible();
    await expect(hero(page)).not.toContainText("Annie Ernaux");
  });

  test("Supprimer at the bottom is quiet and undoable", async ({ page }) => {
    await signInReady(page);
    const title = "Le Mage du Kremlin";
    await addItem(page, "book", title);
    await openBook(page, title);

    const remove = page.getByTestId("detail-delete");
    await expect(remove).toHaveClass(/text-sourdine/);
    await expect(remove).not.toHaveClass(/erreur|danger|(^|\s)bg-/);
    await remove.click();
    await expect(page).toHaveURL(/\/lists\/books$/);
    await expect(page.getByText(selectors.itemDeleted)).toBeVisible();
    await locators.undoButton(page).click();
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  });
});

test.describe("item detail Liés", () => {
  test("Créer un souvenir is prefilled with the book; Relier à… links and unlinks souvenirs", async ({
    page,
  }) => {
    await signInReady(page);
    const title = "La Vie devant soi";
    await addItem(page, "book", title);
    await addSouvenir(page, "Club de lecture", "On a parlé de la fin pendant deux heures.");
    await openBook(page, title);
    await expect(linked(page).getByTestId("linked-row")).toHaveCount(0);

    await linked(page).getByTestId("detail-create-souvenir").click();
    await expect(souvenirSheet(page)).toBeVisible();
    await expect(souvenirSheet(page)).toContainText(title);
    await souvenirSheet(page)
      .getByLabel(t("field.title"), { exact: true })
      .fill("Week-end à Biarritz");
    await souvenirSheet(page).getByTestId("souvenir-submit").click();
    await expect(souvenirSheet(page)).toHaveCount(0);
    await expect(linked(page).getByTestId("linked-row")).toHaveText([/Week-end à Biarritz/]);

    await linked(page).getByTestId("detail-link-picker").click();
    await expect(picker(page)).toBeVisible();
    await expect(
      picker(page).getByRole("button", {
        name: t("links.picker.remove").replace("{title}", "Week-end à Biarritz"),
      }),
    ).toBeVisible();
    await picker(page).getByRole("searchbox").fill("club");
    const result = picker(page)
      .getByTestId("link-picker-result")
      .filter({ hasText: "Club de lecture" });
    await result.click();
    await expect(result).toHaveAttribute("aria-pressed", "true");
    await picker(page).getByTestId("link-picker-done").click();
    await expect(picker(page)).toHaveCount(0);

    const club = linked(page).getByTestId("linked-row").filter({ hasText: "Club de lecture" });
    await expect(club).toContainText("On a parlé de la fin");
    await expect(linked(page).getByTestId("linked-row")).toHaveCount(2);

    await page.reload();
    await expect(linked(page).getByTestId("linked-row")).toHaveCount(2);
    await linked(page).getByTestId("detail-link-picker").click();
    await picker(page)
      .getByRole("button", { name: t("links.picker.remove").replace("{title}", "Club de lecture") })
      .click();
    await picker(page).getByTestId("link-picker-done").click();
    await expect(linked(page).getByTestId("linked-row")).toHaveText([/Week-end à Biarritz/]);
  });

  test("a souvenir links to the book through the shared picker and shows up in its Liés", async ({
    page,
  }) => {
    await signInReady(page);
    const title = "Le Comte de Monte-Cristo";
    await addItem(page, "book", title);
    await addSouvenir(page, "Vacances à Marseille", "Lu sur la plage du Prophète.");

    await page.getByTestId("souvenir-card").filter({ hasText: "Vacances à Marseille" }).click();
    await expect(page).toHaveURL(/\/souvenirs\/[^/]+$/);
    await page.getByTestId("souvenir-link-picker").click();
    await picker(page).getByRole("searchbox").fill("monte");
    await picker(page).getByTestId("link-picker-result").filter({ hasText: title }).click();
    // 028: on the souvenir's page each pick is saved at once.
    await closePicker(page);
    await expect(page.getByRole("main")).toContainText(title);

    await openBook(page, title);
    await expect(
      linked(page).getByTestId("linked-row").filter({ hasText: "Vacances à Marseille" }),
    ).toContainText("Lu sur la plage");
  });
});
