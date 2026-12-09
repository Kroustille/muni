import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";
import { seedFitnessSessionLibrary } from "./fitness-helpers";

test("recovery and adherence settings", async ({ page }) => {
  await signIn(page);
  await seedFitnessSessionLibrary(page, "Companion");
  await page.goto("/fitness/settings");
  await page.getByTestId("fitness-adherence-toggle").check();
  await page.getByRole("button", { name: /Enregistrer/i }).click();

  // The save has no confirmation: wait for the local write before leaving the page.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve, reject) => {
            const open = indexedDB.open("muni");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const request = open.result
                .transaction("fitnessUserSettings")
                .objectStore("fitnessUserSettings")
                .getAll();
              request.onsuccess = () => {
                open.result.close();
                const rows = request.result as { adherenceTrackingEnabled?: boolean }[];
                resolve(rows.some((row) => row.adherenceTrackingEnabled === true));
              };
            };
          }),
      ),
    )
    .toBe(true);

  // Sport lives in Plus › Sport since Aujourd'hui dropped its fitness card (016 US7).
  await page.goto("/fitness/settings");
  await expect(page.getByTestId("fitness-adherence-toggle")).toBeChecked();
  await page.goto("/");
  await expect(page.getByTestId("today-greeting")).toBeVisible();
  await expect(page.getByTestId("home-fitness-card")).toHaveCount(0);
});
