import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { recommendedByLabel, recommenderLabel } from "../../src/components/fields/labels";
import { itemToWire, newItem, type NewItemInput } from "../../src/domain/item";
import { editItem, openItem, openList, readLocalItem, saveItem, signIn, t } from "./list-helpers";
import { openListTab, rows } from "./list-row-helpers";

/**
 * 017 US2 (T1726): the recommender and « Prêté à » text written before 017 becomes people on
 * the first start: one person per name (case and accents ignored), the loan day kept, nothing
 * written twice; the person field then proposes and creates people.
 */

test.use({ serviceWorkers: "block" });

const SYNC_WITHIN_MS = 20_000;

/** Seeds legacy rows on the server, as an older app version would have pushed them. */
async function pushLegacyItems(
  page: Page,
  items: (Partial<NewItemInput> & Pick<NewItemInput, "type" | "title">)[],
): Promise<void> {
  const base = Date.parse("2026-11-01T09:00:00.000Z");
  const rows = items.map((input, index) =>
    itemToWire(
      newItem({
        id: randomUUID(),
        createdAt: new Date(base + index * 60_000).toISOString(),
        ...input,
      }),
    ),
  );
  const response = await page.request.post("/api/sync/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { items: rows },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

const personRows = (page: Page) => page.getByTestId("person-row");
const personRow = (page: Page, name: string) =>
  personRows(page).filter({ has: page.getByRole("link", { name, exact: true }) });

test("legacy recommenders and borrowers become people once, then the field proposes them", async ({
  page,
}) => {
  await signIn(page);
  await pushLegacyItems(page, [
    { type: "book", title: "Veiller sur elle", recommendedBy: "Camille" },
    { type: "book", title: "La Horde du Contrevent", recommendedBy: "camille " },
    { type: "movie", title: "Past Lives", recommendedBy: "Camille" },
    { type: "book", title: "Le Petit Prince", recommendedBy: "Papa" },
    { type: "book", title: "Dune", loanedTo: "Léa", loanedAt: "2026-11-08" },
    { type: "book", title: "Bel-Ami" },
  ]);

  // After the pull: three people, each once, with what they are linked to.
  await expect(async () => {
    await page.goto("/people");
    await expect(personRows(page)).toHaveCount(3, { timeout: 2_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(page.getByTestId("person-count")).toHaveText("3 personnes");
  await expect(personRow(page, "Camille")).toContainText("3 conseils");
  await expect(personRow(page, "Léa")).toContainText("1 prêt");
  await expect(personRow(page, "Papa")).toContainText("1 conseil");

  // The book lent to Léa keeps its day; the text is gone from the device.
  await openList(page, "books");
  await openItem(page, "Dune");
  await expect(
    page.getByTestId("detail-linked").getByTestId("linked-row").filter({ hasText: "Léa" }),
  ).toContainText(t("links.role.loanedSince").replace("{date}", "8 nov."));
  expect(await readLocalItem(page, "Dune")).toMatchObject({
    loanedTo: null,
    loanedToPersonId: expect.any(String),
    loanedAt: "2026-11-08",
  });

  // A reload converts nothing twice.
  await page.reload();
  await page.goto("/people");
  await expect(personRows(page)).toHaveCount(3);

  // The person field: « Cam » proposes Camille; picking her replaces Papa.
  await openList(page, "books");
  await openItem(page, "Le Petit Prince");
  await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Papa"));
  await editItem(page);
  const field = page.getByLabel(recommendedByLabel(), { exact: true });
  await expect(field).toHaveValue("Papa");
  await field.fill("Cam");
  await page.getByRole("option", { name: "Camille", exact: true }).click();
  await expect(field).toHaveValue("Camille");
  await expect(page.getByTestId("recommended-by-token")).toBeVisible();
  await saveItem(page);
  await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Camille"));

  // « Nouvelle personne « Margot » » on a book with nobody yet.
  await openList(page, "books");
  await openItem(page, "Bel-Ami");
  await editItem(page);
  await page.getByLabel(recommendedByLabel(), { exact: true }).fill("Margot");
  await page.getByTestId("recommended-by-create").click();
  await expect(page.getByTestId("recommended-by-token")).toBeVisible();
  await saveItem(page);
  await expect(page.getByTestId("detail-recommended-by")).toHaveText(recommenderLabel("Margot"));

  // Text typed without picking is resolved on save: « léa » is Léa, not a new person.
  await openList(page, "books");
  await openItem(page, "Veiller sur elle");
  await editItem(page);
  await page.getByLabel(t("books.loan.to"), { exact: true }).fill("léa");
  await saveItem(page);
  await expect(page.getByTestId("detail-information")).toContainText("Léa");

  await page.goto("/people");
  await expect(page.getByTestId("person-count")).toHaveText("4 personnes");
  await expect(personRow(page, "Camille")).toContainText("4 conseils");
  await expect(personRow(page, "Léa")).toContainText("2 prêts");
  await expect(personRow(page, "Papa")).toContainText(t("people.summary.none"));

  // Filtres, the recommender chip « Camille »: her books only.
  await openList(page, "books");
  await openListTab(page, "all");
  await page.getByTestId("list-filters").click();
  const sheet = page.getByTestId("list-filters-sheet");
  await expect(sheet.getByTestId("list-filter-recommender")).toHaveText(["Camille", "Margot"]);
  await sheet.getByTestId("list-filter-recommender").filter({ hasText: "Camille" }).click();
  await sheet.getByRole("button", { name: t("list.filters.apply") }).click();
  await expect(rows(page)).toHaveCount(3);
  for (const title of ["Veiller sur elle", "La Horde du Contrevent", "Le Petit Prince"]) {
    await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  }
});
