import { expect, test, type Locator, type Page } from "@playwright/test";
import { PHONE, openSecondDevice, signInReady, t } from "./code-projects-helpers";
import {
  addItem,
  closeQuickAdd,
  locators,
  openItem,
  openList,
  quickAdd,
  quickAddAddButton,
  setItemFields,
} from "./list-helpers";
import { closePicker } from "./people-places-helpers";
import { recommenderLabel } from "../../src/components/fields/labels";
import { fieldBox, openField, seedFullBook } from "./direct-edit-helpers";
import { seedLocal } from "./today-helpers";

/**
 * 017 US1 (T1720, T1748): people in souvenirs and items. A person is created from the picker in
 * three taps offline, her page gathers the souvenirs and the book she recommended, links made
 * from her page land on the souvenir, and a second device sees it all after sync.
 */

test.use(PHONE);

const SYNC_WITHIN_MS = 20_000;

const souvenirSheet = (page: Page): Locator => page.getByTestId("souvenir-sheet");
const picker = (page: Page): Locator => page.getByTestId("link-picker");
const card = (page: Page, title: string): Locator =>
  page.getByTestId("souvenir-card").filter({ hasText: title });

async function openSouvenirList(page: Page): Promise<void> {
  await page.goto("/souvenirs/liste");
  await expect(page.locator("[data-testid=souvenir-add]:visible")).toBeVisible();
}

async function addSouvenir(page: Page, title: string): Promise<void> {
  await openSouvenirList(page);
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
  await expect(card(page, title)).toBeVisible();
}

async function openSouvenir(page: Page, title: string): Promise<void> {
  await openSouvenirList(page);
  await card(page, title).click();
  await expect(page).toHaveURL(/\/souvenirs\/[^/]+$/);
}

test.describe("Personnes in souvenirs and items (017 US1)", () => {
  test("SC-001: Camille created offline from the souvenir sheet; her page gathers everything", async ({
    page,
    browser,
  }) => {
    await signInReady(page);
    await addSouvenir(page, "Anniversaire de Léa");
    await openSouvenirList(page);

    // Offline: a new souvenir, « Ajouter quelqu'un » › « Nouvelle personne « Camille » » › Terminé.
    await page.context().setOffline(true);
    await page.locator("[data-testid=souvenir-add]:visible").click();
    await souvenirSheet(page)
      .getByLabel(t("field.title"), { exact: true })
      .fill("Pique-nique à Gerland");
    let taps = 0;
    await souvenirSheet(page).getByTestId("souvenir-add-person").click();
    taps += 1;
    await expect(picker(page)).toBeVisible();
    await picker(page).getByRole("searchbox").fill("Camille");
    await picker(page).getByTestId("link-picker-create-person").click();
    taps += 1;
    await expect(picker(page).getByTestId("link-picker-selected")).toHaveText(["Camille"]);
    await picker(page).getByTestId("link-picker-done").click();
    taps += 1;
    expect(taps).toBeLessThanOrEqual(3);
    await expect(picker(page)).toHaveCount(0);
    await expect(
      souvenirSheet(page).getByTestId("souvenir-with").getByTestId("souvenir-entity-chip"),
    ).toHaveText(["Camille"]);
    await souvenirSheet(page).getByTestId("souvenir-submit").click();
    await expect(souvenirSheet(page)).toHaveCount(0);
    await expect(card(page, "Pique-nique à Gerland")).toBeVisible();
    await page.context().setOffline(false);

    // The souvenir's « Avec » leads to Camille's page, « Souvenirs ensemble ».
    await openSouvenir(page, "Pique-nique à Gerland");
    const withRow = page.getByTestId("souvenir-with");
    await expect(withRow.getByTestId("souvenir-entity-chip")).toHaveText(["Camille"]);
    await withRow.getByRole("link", { name: "Camille" }).click();
    await expect(page).toHaveURL(/\/people\/[^/]+$/);
    const camilleUrl = new URL(page.url()).pathname;
    await expect(page.getByTestId("person-page")).toBeVisible();
    await expect(page.getByTestId("person-name-title")).toHaveText("Camille");
    await expect(page.getByTestId("person-linked-souvenir")).toContainText(
      t("people.group.souvenir"),
    );
    await expect(page.getByTestId("person-linked-souvenir").getByTestId("linked-row")).toHaveText([
      /Pique-nique à Gerland/,
    ]);

    // A book Camille recommended: said on its own line, not again in « Liés » (028 FR-019).
    await openList(page, "books");
    await addItem(page, "book", "Les Furtifs");
    await openItem(page, "Les Furtifs");
    await setItemFields(page, { recommendedBy: { search: "cam", pick: "Camille" } });
    await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Camille"));
    await expect(page.getByTestId("detail-link-picker")).toBeVisible();
    await expect(page.getByTestId("detail-linked").getByTestId("linked-row")).toHaveCount(0);
    // « Relier à… » links simply: no role to choose there, and Camille has hers already.
    await page.getByTestId("detail-linked").getByTestId("detail-link-picker").click();
    await picker(page).getByTestId("link-picker-kind-person").click();
    await expect(picker(page).getByRole("searchbox")).toBeVisible();
    await expect(picker(page).locator("[data-testid^=link-role]")).toHaveCount(0);
    await expect(
      picker(page).getByTestId("link-picker-result").filter({ hasText: "Camille" }),
    ).toHaveCount(0);
    await closePicker(page);

    // From Camille's page: « Relier à… » › the birthday souvenir.
    await page.goto(camilleUrl);
    await expect(
      page.getByTestId("person-linked-recommended_by").getByTestId("linked-row"),
    ).toHaveText([/Les Furtifs/]);
    await page.getByTestId("person-link-picker").click();
    await picker(page).getByTestId("link-picker-kind-souvenir").click();
    await picker(page).getByRole("searchbox").fill("anniv");
    await picker(page)
      .getByTestId("link-picker-result")
      .filter({ hasText: "Anniversaire de Léa" })
      .click();
    await picker(page).getByTestId("link-picker-done").click();
    await expect(picker(page)).toHaveCount(0);
    await expect(page.getByTestId("person-linked-souvenir").getByTestId("linked-row")).toHaveCount(
      2,
    );
    await openSouvenir(page, "Anniversaire de Léa");
    await expect(page.getByTestId("souvenir-with").getByTestId("souvenir-entity-chip")).toHaveText([
      "Camille",
    ]);

    // Personnes lists her with what she is linked to, from Souvenirs › « Ton carnet ».
    await page.goto("/souvenirs");
    await page.getByTestId("carnet-people").click();
    await expect(page).toHaveURL(/\/people$/);
    const row = page.getByTestId("person-row").filter({ hasText: "Camille" });
    await expect(row).toContainText("2 souvenirs · 1 conseil");

    // A second device sees the person, her links and both groups after sync.
    const other = await openSecondDevice(browser, page);
    await expect(async () => {
      await other.goto(camilleUrl);
      await expect(
        other.getByTestId("person-linked-souvenir").getByTestId("linked-row"),
      ).toHaveCount(2, { timeout: 2_000 });
      await expect(
        other.getByTestId("person-linked-recommended_by").getByTestId("linked-row"),
      ).toHaveCount(1, { timeout: 1_000 });
    }).toPass({ timeout: SYNC_WITHIN_MS });
    await other.context().close();
  });

  test("who recommended or borrowed a book, once deleted: still named, still taken away", async ({
    page,
  }) => {
    await signInReady(page);
    const { book, recommender, borrower } = await seedFullBook(page);
    const deletedAt = new Date().toISOString();
    await seedLocal(page, {
      persons: [recommender, borrower].map((person) => ({ ...person, deletedAt })),
    });
    await page.goto(`/items/${book.id}`);
    await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Camille"));
    await expect(fieldBox(page, "loan")).toContainText("Alex");
    await expect(page.getByTestId("detail-link-picker")).toBeVisible();
    await expect(page.locator("[data-testid^=linked-row]")).toHaveCount(0);

    await openField(page, "recommendedBy");
    await page.getByTestId("person-sheet-remove").tap();
    await expect(page.getByTestId("detail-recommended-by")).toHaveCount(0);
    await openField(page, "loan");
    await page.getByTestId("loan-sheet-return").tap();
    await expect(fieldBox(page, "loan")).toHaveCount(0);
  });

  test("quick add « Avec qui ? » links people to the souvenir just added", async ({ page }) => {
    await signInReady(page);
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("Concert au Zénith");
    const row = quickAdd.manualRow(page, "souvenir");
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added");

    await quickAdd.sheet(page).getByTestId("quick-add-with-whom-open").click();
    const field = quickAdd.sheet(page).getByTestId("quick-add-with-whom");
    await expect(field).toBeFocused();
    await field.fill("Léa");
    await quickAdd.sheet(page).getByTestId("quick-add-with-whom-create").click();
    await expect(quickAdd.sheet(page).getByTestId("quick-add-with-whom-chip")).toHaveText(["Léa"]);
    await expect(field).toHaveValue("");
    // A name and Return: that person, created.
    await field.fill("Papa");
    await field.press("Enter");
    await expect(quickAdd.sheet(page).getByTestId("quick-add-with-whom-chip")).toHaveText([
      "Léa",
      "Papa",
    ]);
    // Léa again from the list: proposed, linked once.
    await field.fill("lé");
    await expect(quickAdd.sheet(page).getByTestId("quick-add-with-whom-option")).toHaveCount(0);
    await closeQuickAdd(page);

    await openSouvenir(page, "Concert au Zénith");
    await expect(page.getByTestId("souvenir-with").getByTestId("souvenir-entity-chip")).toHaveText([
      "Léa",
      "Papa",
    ]);
    await page.goto("/people");
    await expect(page.getByTestId("person-row")).toHaveCount(2);
    await expect(page.getByTestId("person-count")).toHaveText("2 personnes");
  });
});
