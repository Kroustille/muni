import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";

const SESSION_PAGE = /\/fitness\/sessions\/[0-9a-f-]{36}$/;

test.describe("fitness session library", () => {
  test("creates a séance offline", async ({ page, context }) => {
    await signIn(page);
    await page.goto("/fitness/sessions");
    await expect(page.getByTestId("fitness-session-list-page")).toBeVisible();
    await context.setOffline(true);
    await page.getByTestId("fitness-new-session").click();
    await page.getByTestId("fitness-new-session-title").fill("Force 3x");
    // « Créer » writes locally, then routes to the séance: client-side when the route data is
    // cached, else through a browser navigation (which fails offline). Either one starts once
    // the write is done, so reconnecting cannot interrupt it.
    const leaving = Promise.race([
      page.waitForURL(SESSION_PAGE),
      page.waitForRequest(
        (request) => request.isNavigationRequest() && SESSION_PAGE.test(request.url()),
      ),
    ]);
    await page.getByTestId("fitness-new-session-create").click();
    await leaving;
    await context.setOffline(false);
    await page.goto("/fitness/sessions");
    await expect(
      page.getByTestId("fitness-session-row").filter({ hasText: "Force 3x" }),
    ).toBeVisible();
  });
});
