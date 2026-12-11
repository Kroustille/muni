import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { addSessionExercise, createSession, rowAction, t } from "./fitness-helpers";

test("deletes a séance from the list, with undo", async ({ page }) => {
  await signIn(page);
  await createSession(page, "À supprimer");
  await page.goto("/fitness/sessions");
  const row = page.getByTestId("fitness-session-row").filter({ hasText: "À supprimer" });
  await rowAction(
    page,
    row.getByTestId("fitness-session-row-menu"),
    "fitness-session-action-delete",
  );
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: t("action.undo") }).click();
  await expect(row).toBeVisible();
});

test("shows French exercise labels and can remove one from a séance", async ({ page }) => {
  await signIn(page);
  await createSession(page, "Labels");
  await addSessionExercise(page, "pompes", /^Pompes$/i);
  const rows = page.getByTestId("fitness-session-exercises").locator("li");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Pompes");
  await rowAction(
    page,
    rows.first().getByTestId("fitness-session-exercise-menu"),
    "fitness-session-exercise-remove",
  );
  await expect(rows).toHaveCount(0);
});

test("lists the exercise just picked under recents when the picker opens again", async ({
  page,
}) => {
  await signIn(page);
  await createSession(page, "Récents");
  const picker = page.getByTestId("fitness-exercise-picker");
  const recents = picker
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: t("fitness.picker.recent") }) });

  await page.getByTestId("fitness-session-add-exercise").click();
  await expect(picker.getByRole("button", { name: /^Pompes$/i }).first()).toBeVisible();
  await expect(recents).toHaveCount(0);
  await page.getByTestId("fitness-exercise-search").fill("pompes");
  await picker
    .getByRole("button", { name: /^Pompes$/i })
    .first()
    .click();
  await expect(picker).toHaveCount(0);

  await page.getByTestId("fitness-session-add-exercise").click();
  await page.getByTestId("fitness-exercise-search").fill("");
  await expect(recents.getByRole("button", { name: "Pompes" })).toBeVisible();
});
