import { expect, test } from "@playwright/test";
import { signIn } from "./list-helpers";

test.describe("fitness session library", () => {
  test("creates templates offline", async ({ page, context }) => {
    await signIn(page);
    await page.goto("/fitness/sessions");
    await page.getByRole("button", { name: /Ajouter une séance/i }).click();
    await page.getByTestId("fitness-session-template-title").fill("Force 3x");
    await context.setOffline(true);
    // Save writes locally, then routes to /fitness: client-side when the route data is
    // already prefetched or cached, else through a browser navigation (which fails offline).
    // Either one starts once the write is done, so reconnecting cannot interrupt it.
    const leaving = Promise.race([
      page.waitForURL(/\/fitness$/),
      page.waitForRequest(
        (request) =>
          request.isNavigationRequest() && new URL(request.url()).pathname === "/fitness",
      ),
    ]);
    await page.getByTestId("fitness-session-library-save").click();
    await leaving;
    // The template is written locally while offline; verify it persisted after reconnecting.
    await context.setOffline(false);
    await page.goto("/fitness/sessions");
    await expect
      .poll(() =>
        page
          .getByTestId("fitness-session-template-title")
          .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value)),
      )
      .toContain("Force 3x");
  });
});
