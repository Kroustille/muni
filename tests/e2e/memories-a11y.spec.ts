import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { signIn, t } from "./list-helpers";
import { addSouvenirPlace } from "./people-places-helpers";

/**
 * 015 T1581: the Souvenirs and Progression screens, the souvenir sheet and the Fil de vie, its
 * squares, period and « Moments forts » included (027), pass axe (WCAG 2.1 AA, serious and critical) in light and dark, on a phone.
 */
test.use({ viewport: { width: 390, height: 844 } });

const sheet = (page: Page) => page.getByTestId("souvenir-sheet");

test("Souvenirs, Progression and Moments forts pass axe in light and dark", async ({ page }) => {
  await signIn(page);

  await page.goto("/souvenirs/liste");
  await expect(page.getByTestId("memories-list-empty")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // The sheet with every field filled, as the user leaves it before saving.
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await sheet(page).getByLabel(t("field.title"), { exact: true }).fill("Fête de la musique");
  // 017: the place is a Lieu picked in « Où ».
  await addSouvenirPlace(page, sheet(page), "Lyon");
  await sheet(page).getByLabel(t("memories.field.body")).fill("On a dansé jusqu'au matin.");
  await sheet(page)
    .getByRole("button", { name: t("books.mood.joyeux"), exact: true })
    .click();
  await sheet(page).getByTestId("souvenir-favourite-toggle").click();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=souvenir-sheet]" });
  await sheet(page).getByTestId("souvenir-submit").click();
  await expect(sheet(page)).toHaveCount(0);

  const card = page.getByTestId("souvenir-card").filter({ hasText: "Fête de la musique" });
  await expect(card).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await card.click();
  await expect(page.getByRole("heading", { name: "Fête de la musique", level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Fil de vie: tabs, squares, period, look-back tiles, filters and the souvenir entry.
  await page.goto("/souvenirs");
  await expect(page.getByTestId("timeline-filters")).toBeVisible();
  await expect(page.getByTestId("timeline-month").first()).toContainText("Fête de la musique");
  await expectNoSeriousA11yViolations(page);

  await page.goto("/progression");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.goto("/progression/objectifs/nouveau");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // The souvenir earned « Premier souvenir noté ».
  const firstSouvenir = t("progression.achievement.rule.souvenirs_added_one");
  await page.goto("/progression/realisations");
  await expect(page.getByText(firstSouvenir)).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // « Mois »: the summary with « Moments forts », and a day selected in the squares.
  await page.goto("/souvenirs?period=month");
  await expect(page.getByTestId("timeline-highlights")).toContainText("Fête de la musique");
  await page.getByTestId("timeline-square").last().click();
  await expect(page.getByTestId("timeline-squares-open")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
