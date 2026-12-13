import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { souvenirToWire } from "../../src/domain/souvenir";
import { signIn, t } from "./list-helpers";
import { addSouvenirPerson } from "./people-places-helpers";

/**
 * 017 US4 (T1736): keep people tidy. A note and a new name show everywhere; « Cam » merges into
 * « Camille » with the link count in the confirmation; two « Élodie » are flagged « Doublon
 * possible » and merged from the list; a deleted person comes back with « Annuler », then stays
 * visible on souvenirs as « … · supprimé » with a remove button; an unknown id reads « Élément
 * supprimé ».
 */

test.use({ serviceWorkers: "block" });

const SYNC_WITHIN_MS = 20_000;

const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");
const personRows = (page: Page) => page.getByTestId("person-row");
const personRow = (page: Page, name: string) =>
  personRows(page).filter({ has: page.getByRole("link", { name, exact: true }) });
const withRow = (page: Page) => page.getByTestId("souvenir-with");

async function addSouvenir(page: Page, title: string, people: string[]): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  for (const name of people) await addSouvenirPerson(page, souvenirSheet(page), name);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
}

async function openSouvenir(page: Page, title: string): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.getByTestId("souvenir-card").filter({ hasText: title }).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
}

async function openPerson(page: Page, name: string): Promise<void> {
  await page.goto("/people");
  await personRow(page, name).getByRole("link", { name, exact: true }).click();
  await expect(page.getByTestId("person-name-title")).toHaveText(name);
}

async function addPerson(page: Page, name: string): Promise<void> {
  await page.goto("/people");
  await page.getByTestId("person-add").click();
  await page.getByTestId("person-name").fill(name);
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText(name);
}

test("rename, note, merge, duplicates and delete keep every link readable", async ({ page }) => {
  test.slow();
  await signIn(page);
  await addSouvenir(page, "Pique-nique", ["Camille", "Cam"]);
  await addSouvenir(page, "Anniversaire", ["Cam"]);

  // A note in her own words, and a new name: both show everywhere (AS1).
  await openPerson(page, "Camille");
  await page.getByTestId("person-add-note").click();
  await page.getByTestId("person-note").fill("Ma sœur");
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-note-text")).toHaveText("Ma sœur");
  await page.getByTestId("person-menu").click();
  await page.getByTestId("person-menu-edit").click();
  await page.getByTestId("person-name").fill("Camille Durand");
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText("Camille Durand");
  await openSouvenir(page, "Pique-nique");
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveText([
    "Camille Durand",
    "Cam",
  ]);

  // « Fusionner avec… » on Cam: the confirmation counts the links that move (AS2).
  await openPerson(page, "Cam");
  await page.getByTestId("person-menu").click();
  await page.getByTestId("person-menu-merge").click();
  await page.getByTestId("merge-sheet").getByTestId("merge-search").fill("dur");
  await page.getByTestId("merge-candidate").filter({ hasText: "Camille Durand" }).click();
  await expect(page.getByTestId("merge-body")).toHaveText(tPluralBody(2, "Cam", "Camille Durand"));
  await page.getByTestId("merge-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText("Camille Durand");
  await expect(page.getByRole("status").filter({ hasText: "Fusion faite" })).toHaveText(
    t("people.merge.done").replace("{name}", "Camille Durand"),
  );
  await expect(page.getByTestId("person-linked-souvenir").getByTestId("linked-row")).toHaveCount(2);
  await page.goto("/people");
  await expect(personRows(page)).toHaveCount(1);
  await openSouvenir(page, "Pique-nique");
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveText(["Camille Durand"]);

  // Two « Élodie »: « Doublon possible », merged from the row's actions (AS3).
  await addPerson(page, "Élodie");
  await addPerson(page, "elodie");
  await page.goto("/people");
  await expect(page.getByTestId("duplicate-tag")).toHaveCount(2);
  await personRow(page, "elodie").hover();
  await personRow(page, "elodie").getByTestId("list-row-actions").click();
  await page.getByTestId("person-merge-twin").click();
  await expect(page.getByTestId("merge-body")).toHaveText(
    t("people.merge.bodyEmpty").replace("{source}", "elodie"),
  );
  await page.getByTestId("merge-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText("Élodie");
  await page.goto("/people");
  await expect(personRows(page)).toHaveCount(2);
  await expect(page.getByTestId("duplicate-tag")).toHaveCount(0);

  // Delete with undo (AS4): « Annuler » brings her back…
  await openPerson(page, "Camille Durand");
  await page.getByTestId("person-menu").click();
  await page.getByTestId("person-menu-delete").click();
  await expect(page).toHaveURL(/\/people$/);
  await page.getByRole("button", { name: t("action.cancel") }).click();
  await expect(personRow(page, "Camille Durand")).toBeVisible();
  // …and once the toast is gone, souvenirs keep her as « … · supprimé », removable.
  await openPerson(page, "Camille Durand");
  await page.getByTestId("person-menu").click();
  await page.getByTestId("person-menu-delete").click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("button", { name: t("action.cancel") })).toHaveCount(0, {
    timeout: 10_000,
  });
  await openSouvenir(page, "Pique-nique");
  const gone = t("links.deleted").replace("{name}", "Camille Durand");
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveText([gone]);
  await withRow(page)
    .getByRole("button", { name: t("people.field.remove").replace("{name}", gone) })
    .click();
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveCount(0);

  // A person this device never saw (AS5): « Élément supprimé », removable too.
  const unknown = randomUUID();
  const response = await page.request.post("/api/sync/memories-growth/push", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      souvenirs: [
        souvenirToWire({
          id: randomUUID(),
          title: "Mariage de Paul",
          occurredOn: "2025-06-21",
          body: null,
          mood: null,
          place: null,
          favourite: false,
          links: [{ kind: "person", id: unknown }],
          createdAt: "2025-06-21T20:00:00.000Z",
          deletedAt: null,
          fieldsUpdatedAt: {},
        }),
      ],
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await expect(async () => {
    await page.goto("/souvenirs/liste");
    await expect(
      page.getByTestId("souvenir-card").filter({ hasText: "Mariage de Paul" }),
    ).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await openSouvenir(page, "Mariage de Paul");
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveText([t("links.missing")]);
  await withRow(page)
    .getByRole("button", { name: t("people.field.remove").replace("{name}", t("links.missing")) })
    .click();
  await expect(withRow(page).getByTestId("souvenir-entity-chip")).toHaveCount(0);
});

/** « Les 2 liens de Cam iront vers Camille Durand. La fiche de Cam sera retirée. » */
function tPluralBody(count: number, source: string, target: string): string {
  return t(count === 1 ? "people.merge.body_one" : "people.merge.body_other")
    .replaceAll("{count}", String(count))
    .replaceAll("{source}", source)
    .replaceAll("{target}", target);
}
