import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { souvenirToWire } from "../../src/domain/souvenir";
import { signIn, t } from "./list-helpers";
import { addSouvenirPlace, linkChip } from "./people-places-helpers";

/**
 * 017 US3 (T1731): places on souvenirs. « Nouveau lieu « Strasbourg » » is created inline from
 * the « Où » row, offline; a second souvenir picks the same place from its detail; the place
 * page lists both newest first; a souvenir an older app version wrote with the text
 * « strasbourg » joins the same place; search finds the place and its souvenirs.
 */

test.use({ serviceWorkers: "block" });

const SYNC_WITHIN_MS = 20_000;

const sheet = (page: Page) => page.getByTestId("souvenir-sheet");
const placeRows = (page: Page) => page.getByTestId("place-row");
const souvenirsHere = (page: Page) =>
  page.getByTestId("place-linked-souvenir").getByTestId("linked-row");

/** From the Souvenirs list (already open, so it works offline). */
async function addSouvenir(
  page: Page,
  fields: { title: string; date: string; place?: string },
): Promise<void> {
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByLabel(t("field.title"), { exact: true }).fill(fields.title);
  await sheet(page).getByLabel(t("memories.field.date")).fill(fields.date);
  if (fields.place) await addSouvenirPlace(page, sheet(page), fields.place);
  await sheet(page).getByTestId("souvenir-submit").click();
  await expect(sheet(page)).toHaveCount(0);
}

/** Seeds a souvenir on the server as an older app version would have: free-text place. */
async function pushLegacySouvenir(
  page: Page,
  fields: { title: string; occurredOn: string; place: string },
): Promise<void> {
  const wire = souvenirToWire({
    id: randomUUID(),
    ...fields,
    body: null,
    mood: null,
    favourite: false,
    links: [],
    createdAt: "2026-01-02T09:00:00.000Z",
    deletedAt: null,
    fieldsUpdatedAt: {},
  });
  const response = await page.request.post("/api/sync/memories-growth/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { souvenirs: [wire] },
  });
  expect(response.ok(), await response.text()).toBe(true);
}

test("souvenirs share a place, and the old free-text place joins it", async ({ page }) => {
  await signIn(page);
  await page.goto("/souvenirs/liste");
  await expect(page.getByRole("heading", { name: t("memories.title"), level: 1 })).toBeVisible();

  // Offline: the place is created inline, in the « Où » row of the sheet (AS1).
  await page.context().setOffline(true);
  await addSouvenir(page, { title: "Marché de Noël", date: "2025-12-06", place: "Strasbourg" });
  const marche = page.getByTestId("souvenir-card").filter({ hasText: "Marché de Noël" });
  await expect(linkChip(marche, "Strasbourg")).toBeVisible();
  await page.context().setOffline(false);

  // A second souvenir picks the existing place from its detail: no second Strasbourg.
  await addSouvenir(page, { title: "Tarte flambée chez Yvonne", date: "2026-03-14" });
  await page.getByTestId("souvenir-card").filter({ hasText: "Tarte flambée" }).click();
  const where = page.getByTestId("souvenir-where");
  await addSouvenirPlace(page, page.getByRole("main"), "Strasbourg");
  await expect(where.getByTestId("souvenir-entity-chip")).toHaveText(["Strasbourg"]);

  await page.goto("/places");
  await expect(placeRows(page)).toHaveCount(1);
  await expect(placeRows(page)).toContainText("2 souvenirs");

  // The place page: « Souvenirs ici », newest first (AS2).
  await placeRows(page).getByRole("link", { name: "Strasbourg", exact: true }).click();
  await expect(page.getByTestId("place-page")).toBeVisible();
  await expect(souvenirsHere(page)).toHaveCount(2);
  await expect(souvenirsHere(page).nth(0)).toContainText("Tarte flambée chez Yvonne");
  await expect(souvenirsHere(page).nth(1)).toContainText("Marché de Noël");

  // An older tab wrote « strasbourg » as text: after the pull it joins the same place (AS3).
  await pushLegacySouvenir(page, {
    title: "Cathédrale sous la neige",
    occurredOn: "2025-01-10",
    place: "strasbourg",
  });
  const placeUrl = page.url();
  await expect(async () => {
    await page.goto(placeUrl);
    await expect(souvenirsHere(page)).toHaveCount(3, { timeout: 2_000 });
  }).toPass({ timeout: SYNC_WITHIN_MS });
  await expect(souvenirsHere(page).nth(2)).toContainText("Cathédrale sous la neige");
  await page.goto("/places");
  await expect(placeRows(page)).toHaveCount(1);
  await expect(page.getByTestId("place-count")).toHaveText("1 lieu");

  // Search finds the place under « Lieux » and its souvenirs, titles without the name included.
  await page.goto("/search");
  await page.getByPlaceholder(t("search.placeholder")).fill("strasbourg");
  await page.getByPlaceholder(t("search.placeholder")).press("Enter");
  await expect(page.getByTestId("search-result-place")).toHaveCount(1);
  await expect(page.getByTestId("search-result-place")).toContainText("Strasbourg");
  await expect(page.getByTestId("search-souvenirs").getByRole("listitem")).toHaveCount(3);
  await page.getByTestId("search-result-place").getByRole("link", { name: "Strasbourg" }).click();
  await expect(page.getByTestId("place-page")).toBeVisible();
});
