import { expect, type Locator, type Page } from "@playwright/test";

import { t } from "./list-helpers";

/** 017 Personnes & lieux: the shared LinkPicker and the souvenir's « Avec » / « Où » rows. */

export const picker = (page: Page): Locator => page.getByTestId("link-picker");

/**
 * In the open picker: picks the person or place named `name`, creating it when it does not
 * exist yet (« Nouvelle personne « … » » / « Nouveau lieu « … » »), then closes it.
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
  await closePicker(page);
}

/** « Terminé »; on a page edited in place (028) every pick is saved already, so its cross. */
export async function closePicker(page: Page): Promise<void> {
  const done = picker(page).getByTestId("link-picker-done");
  if ((await done.count()) > 0) await done.click();
  else
    await picker(page)
      .getByRole("button", { name: t("action.close"), exact: true })
      .click();
  await expect(picker(page)).toHaveCount(0);
}

/**
 * What opens the picker: « Ajouter … » in the sheet of a new souvenir; « + » on its page, or
 * « Changer » once there is someone (028). `scope` is the sheet, or the page's `main`.
 */
const pickerOpener = (scope: Locator, kind: "person" | "place"): Locator => {
  const field = kind === "person" ? "with" : "where";
  return scope
    .getByTestId(`souvenir-add-${kind}`)
    .or(scope.locator(`[data-add="${field}"]`))
    .or(scope.locator(`[data-field="${field}"]`).getByTestId("edit-change"));
};

/** A place on a souvenir, from its sheet or its page. */
export async function addSouvenirPlace(page: Page, scope: Locator, name: string): Promise<void> {
  await pickerOpener(scope, "place").click();
  await pickEntity(page, "place", name);
}

/** A person on a souvenir, from its sheet or its page. */
export async function addSouvenirPerson(page: Page, scope: Locator, name: string): Promise<void> {
  await pickerOpener(scope, "person").click();
  await pickEntity(page, "person", name);
}

/** A souvenir card's (or detail's) chip for a linked person or place. */
export const linkChip = (scope: Locator, name: string): Locator =>
  scope.getByTestId("souvenir-link-chip").filter({ hasText: name });
