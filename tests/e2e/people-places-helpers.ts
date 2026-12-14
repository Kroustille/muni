import { expect, type Locator, type Page } from "@playwright/test";

/** 017 Personnes & lieux: the shared LinkPicker and the souvenir's « Avec » / « Où » rows. */

export const picker = (page: Page): Locator => page.getByTestId("link-picker");

/**
 * In the open picker: picks the person or place named `name`, creating it when it does not
 * exist yet (« Nouvelle personne « … » » / « Nouveau lieu « … » »), then « Terminé ».
 */
export async function pickEntity(
  page: Page,
  kind: "person" | "place",
  name: string,
): Promise<void> {
  await expect(picker(page)).toBeVisible();
  await picker(page).getByRole("searchbox").fill(name);
  const create = picker(page).getByTestId(`link-picker-create-${kind}`);
  const existing = picker(page)
    .getByTestId("link-picker-result")
    .filter({ has: page.getByText(name, { exact: true }) });
  await expect(create.or(existing).first()).toBeVisible();
  if (await create.isVisible()) await create.click();
  else await existing.first().click();
  // Exact text: « Cam » must not also match a « Camille » picked before it (the substring
  // match let the check pass before the click landed, then fail once both were selected).
  await expect(
    picker(page)
      .getByTestId("link-picker-selected")
      .filter({ has: page.getByText(name, { exact: true }) }),
  ).toHaveCount(1);
  await picker(page).getByTestId("link-picker-done").click();
  await expect(picker(page)).toHaveCount(0);
}

/** « Ajouter un lieu » on a souvenir (sheet or detail), then the place. */
export async function addSouvenirPlace(page: Page, scope: Locator, name: string): Promise<void> {
  await scope.getByTestId("souvenir-add-place").click();
  await pickEntity(page, "place", name);
}

/** « Ajouter quelqu'un » on a souvenir (sheet or detail), then the person. */
export async function addSouvenirPerson(page: Page, scope: Locator, name: string): Promise<void> {
  await scope.getByTestId("souvenir-add-person").click();
  await pickEntity(page, "person", name);
}

/** A souvenir card's (or detail's) chip for a linked person or place. */
export const linkChip = (scope: Locator, name: string): Locator =>
  scope.getByTestId("souvenir-link-chip").filter({ hasText: name });
