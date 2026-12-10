import { expect, test } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";
import { seedFitnessSessionLibrary } from "./fitness-helpers";

const t = (key: keyof typeof fr): string => fr[key];

test("deletes session template with undo", async ({ page }) => {
  await signIn(page);
  await seedFitnessSessionLibrary(page, "À supprimer");
  await page.goto("/fitness/sessions");
  await page.getByTestId("fitness-session-template-delete").click();
  await expect(page.getByRole("button", { name: /Annuler/i })).toBeVisible();
  await page.getByRole("button", { name: /Annuler/i }).click();
  await expect(page.getByTestId("fitness-session-template-title")).toHaveValue("À supprimer");
});

test("shows French exercise labels and can remove from template", async ({ page }) => {
  await signIn(page);
  await page.goto("/fitness/sessions");
  await page.getByRole("button", { name: /Ajouter une séance/i }).click();
  await page.getByRole("button", { name: /Ajouter un exercice/i }).click();
  await page.getByTestId("fitness-exercise-search").fill("pompes");
  await page
    .getByRole("button", { name: /^Pompes$/i })
    .first()
    .click();
  await expect(page.getByTestId("fitness-session-exercise-label-pompes")).toHaveText("Pompes");
  await page.getByTestId("fitness-session-template-exercise-remove").click();
  await expect(page.getByTestId("fitness-session-exercise-label-pompes")).toHaveCount(0);
});

test("lists the exercise just picked under recents when the picker opens again", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/fitness/sessions");
  await page.getByRole("button", { name: /Ajouter une séance/i }).click();
  const picker = page.getByTestId("fitness-exercise-picker");
  const recents = picker
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: t("fitness.picker.recent") }) });

  await page.getByRole("button", { name: /Ajouter un exercice/i }).click();
  await expect(picker.getByRole("button", { name: /^Pompes$/i }).first()).toBeVisible();
  await expect(recents).toHaveCount(0);
  await page.getByTestId("fitness-exercise-search").fill("pompes");
  await picker
    .getByRole("button", { name: /^Pompes$/i })
    .first()
    .click();
  await expect(picker).toHaveCount(0);

  // The search typed before is kept; recents show with an empty search only.
  await page.getByRole("button", { name: /Ajouter un exercice/i }).click();
  await page.getByTestId("fitness-exercise-search").fill("");
  await expect(recents.getByRole("button", { name: "Pompes" })).toBeVisible();
});
