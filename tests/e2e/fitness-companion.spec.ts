import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { t } from "./fitness-helpers";

test("recovery and adherence settings save at once", async ({ page }) => {
  await signIn(page);
  await page.goto("/fitness/settings");
  // The page is named like the Sport header link that opens it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("fitness.settings.open"));
  const adherence = page.getByTestId("fitness-adherence-toggle");
  await expect(adherence).toBeEnabled();
  await adherence.click();
  await expect(adherence).toBeChecked();
  // Each switch saves on its own: « Enregistré » shows once the local write is done.
  await expect(page.getByTestId("fitness-settings-saved")).toHaveText(t("fitness.settings.saved"));
  await expect(page.getByRole("button", { name: /^Enregistrer$/ })).toHaveCount(0);

  await page.goto("/fitness/settings");
  await expect(page.getByTestId("fitness-adherence-toggle")).toBeChecked();
  await expect(page.getByTestId("fitness-suggestions-toggle")).toBeChecked();
  await expect(page.getByLabel(/kg/)).toHaveCount(0);
  // Sport lives in Plus › Sport since Aujourd'hui dropped its fitness card (016 US7).
  await page.goto("/");
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await expect(page.getByTestId("home-fitness-card")).toHaveCount(0);
});
