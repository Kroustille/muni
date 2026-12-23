import { expect, test, type Page } from "@playwright/test";

import { recommendedByLabel } from "../../src/components/fields/labels";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { openField } from "./direct-edit-helpers";
import { addItem, expectItemFields, openItem, openList, signIn, t } from "./list-helpers";
import { addSouvenirPerson, addSouvenirPlace } from "./people-places-helpers";

/**
 * 017 T1745: Personnes and Lieux pass axe (WCAG 2.1 AA, serious and critical) in light and dark
 * on a phone: the lists with « Doublon possible », a person's and a place's page, the merge
 * sheets. The sheet that names a person works by keyboard; chip remove buttons say whom they
 * remove; the merge confirmation takes the focus.
 */
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

const sheet = (page: Page) => page.getByTestId("souvenir-sheet");

async function addPerson(page: Page, name: string): Promise<void> {
  await page.goto("/people");
  await page.getByTestId("person-add").click();
  await page.getByTestId("person-name").fill(name);
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-name-title")).toHaveText(name);
}

test("people and places screens pass axe; the person sheet and merge work by keyboard", async ({
  page,
}) => {
  test.slow();
  await signIn(page);
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await sheet(page).getByLabel(t("field.title"), { exact: true }).fill("Vendanges");
  await addSouvenirPerson(page, sheet(page), "Camille");
  await addSouvenirPlace(page, sheet(page), "Riquewihr");
  // Each chip's × says whom it removes.
  await expect(
    sheet(page).getByRole("button", {
      name: t("people.field.remove").replace("{name}", "Camille"),
    }),
  ).toBeVisible();
  await sheet(page).getByTestId("souvenir-submit").click();
  await expect(sheet(page)).toHaveCount(0);

  // Who recommended a book, by keyboard: names at once, a search, then the focus back on the page.
  await openList(page, "books");
  await addItem(page, "book", "Vendanges tardives");
  await openItem(page, "Vendanges tardives");
  await page.locator("[data-add=recommendedBy]").focus();
  await page.keyboard.press("Enter");
  const names = page.getByRole("dialog", { name: recommendedByLabel() });
  await expect(names.getByRole("list", { name: t("edit.person.names") })).toContainText("Camille");
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=person-sheet]" });
  // The cross, then the search.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(names.getByRole("searchbox", { name: t("edit.person.search") })).toBeFocused();
  await page.keyboard.type("cam");
  await expect(names.getByTestId("person-sheet-create")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(names.getByRole("button", { name: "Camille" }).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(names).toHaveCount(0);
  await expectItemFields(page, { recommendedBy: "Camille" });
  const change = page.locator("[data-field=recommendedBy]").getByTestId("edit-open");
  await expect(change).toBeFocused();
  await expect(change).toHaveAccessibleName(/Camille/u);
  await openField(page, "recommendedBy");
  await expect(names.getByRole("button", { name: "Camille" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(names).toHaveCount(0);

  // A person's page with a note, then a place's page.
  await page.goto("/people");
  await page.getByRole("link", { name: "Camille", exact: true }).click();
  await page.getByTestId("person-add-note").click();
  await page.getByTestId("person-note").fill("Ma cousine, toujours partante.");
  await page.getByTestId("person-submit").click();
  await expect(page.getByTestId("person-linked-recommended_by")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.goto("/places");
  await page.getByRole("link", { name: "Riquewihr", exact: true }).click();
  await expect(page.getByTestId("place-linked-souvenir")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.goto("/places");
  await expect(page.getByTestId("place-row")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);

  // The list with two « Camille »: « Doublon possible », then the merge by keyboard.
  await addPerson(page, "camille");
  await page.goto("/people");
  await expect(page.getByTestId("duplicate-tag")).toHaveCount(2);
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("link", { name: "camille", exact: true }).click();
  await page.getByTestId("person-menu").click();
  await page.getByTestId("person-menu-merge").click();
  const pick = page.getByTestId("merge-sheet");
  await expect(pick.getByTestId("merge-search")).toBeFocused();
  await expect(pick.getByTestId("merge-candidate")).toHaveCount(1);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=merge-sheet]" });
  await page.keyboard.press("Tab");
  await expect(pick.getByTestId("merge-candidate")).toBeFocused();
  await page.keyboard.press("Enter");
  const confirm = page.getByTestId("merge-confirm");
  await expect(confirm.getByTestId("merge-body")).toBeVisible();
  // The question takes the focus, so it is read before « Annuler » and « Fusionner ».
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(document.activeElement?.closest("[data-testid=merge-confirm]"))),
    )
    .toBe(true);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=merge-confirm]" });
  await confirm.getByTestId("merge-submit").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("person-name-title")).toHaveText("Camille");
});
