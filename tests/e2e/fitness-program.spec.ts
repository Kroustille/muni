import { expect, test } from "@playwright/test";
import { addSessionExercise, startSession } from "./fitness-helpers";
import { signInWithWorker } from "./pages-from-device-helpers";

const SESSION_PAGE = /\/fitness\/sessions\/[0-9a-f-]{36}$/;

test.describe("fitness session library", () => {
  test("creates a séance offline, and starts it", async ({ page, context }) => {
    await signInWithWorker(page);
    await page.goto("/fitness/sessions");
    await expect(page.getByTestId("fitness-session-list-page")).toBeVisible();
    await context.setOffline(true);
    await page.getByTestId("fitness-new-session").click();
    await page.getByTestId("fitness-new-session-title").fill("Force 3x");
    // « Créer » opens the new séance's page, never opened before, and « Commencer » the workout's.
    await page.getByTestId("fitness-new-session-create").click();
    await expect(page).toHaveURL(SESSION_PAGE);
    await expect(page.getByTestId("fitness-session-title")).toHaveText("Force 3x");
    await addSessionExercise(page, "squat", /^Squat à la barre$/i);
    await startSession(page);
    await page.goto("/fitness/sessions");
    await expect(
      page.getByTestId("fitness-session-row").filter({ hasText: "Force 3x" }),
    ).toBeVisible();
    await context.setOffline(false);
  });
});
