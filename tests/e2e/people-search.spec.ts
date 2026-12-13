import { expect, test, type Page } from "@playwright/test";

import { signIn, t } from "./list-helpers";
import { addSouvenirPerson, picker } from "./people-places-helpers";

/**
 * 017 US5 (T1741): find people. Search « elodie » finds Élodie under « Personnes »; Souvenirs ›
 * Personnes lists everyone in French order with plural summaries; the picker searches people
 * offline.
 */

test.use({ serviceWorkers: "block" });

const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");
const personRows = (page: Page) => page.getByTestId("person-row");

async function addSouvenir(page: Page, title: string, people: string[]): Promise<void> {
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  for (const name of people) await addSouvenirPerson(page, souvenirSheet(page), name);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
}

async function addPerson(page: Page, name: string): Promise<void> {
  await page.goto("/people");
  await page.getByTestId("person-add").click();
  await page.getByTestId("person-name").fill(name);
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText(name);
}

test("people are found by any spelling, listed in French order, and searched offline", async ({
  page,
}) => {
  await signIn(page);
  await addPerson(page, "Zoé");
  await addPerson(page, "Ève");
  await page.goto("/souvenirs/liste");
  await addSouvenir(page, "Rando au Hohneck", ["Élodie", "Arthur"]);
  await addSouvenir(page, "Brunch", ["Arthur"]);

  // Global search, accents and case ignored (AS1).
  await page.goto("/search");
  await page.getByPlaceholder(t("search.placeholder")).fill("ELODIE");
  await page.getByPlaceholder(t("search.placeholder")).press("Enter");
  const people = page.getByTestId("search-result-person");
  await expect(people).toHaveCount(1);
  await expect(page.getByRole("heading", { name: t("search.group.people") })).toBeVisible();
  await people.getByRole("link", { name: "Élodie" }).click();
  await expect(page.getByTestId("person-name-title")).toHaveText("Élodie");

  // Souvenirs › « Ton carnet » › Personnes: French order, plural summaries (AS2).
  await page.goto("/souvenirs");
  await page.getByTestId("carnet-people").click();
  await expect(page.getByTestId("person-count")).toHaveText("4 personnes");
  await expect(personRows(page).getByRole("link")).toHaveText(["Arthur", "Élodie", "Ève", "Zoé"]);
  await expect(personRows(page).nth(0)).toContainText("2 souvenirs");
  await expect(personRows(page).nth(1)).toContainText("1 souvenir");
  await expect(personRows(page).nth(2)).toContainText(t("people.summary.none"));
  await page.getByTestId("person-search").fill("eve");
  await expect(personRows(page).getByRole("link")).toHaveText(["Ève"]);

  // The picker searches people locally, offline (AS3).
  await page.goto("/souvenirs/liste");
  await page.getByTestId("souvenir-card").filter({ hasText: "Brunch" }).click();
  await expect(page.getByRole("heading", { name: "Brunch", level: 1 })).toBeVisible();
  await page.context().setOffline(true);
  await page.getByTestId("souvenir-with").getByTestId("souvenir-add-person").click();
  await picker(page).getByRole("searchbox").fill("zoe");
  await picker(page).getByTestId("link-picker-result").filter({ hasText: "Zoé" }).click();
  await picker(page).getByTestId("link-picker-done").click();
  await expect(page.getByTestId("souvenir-with").getByTestId("souvenir-entity-chip")).toHaveText([
    "Arthur",
    "Zoé",
  ]);
  await page.context().setOffline(false);
});
