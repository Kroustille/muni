import { expect, test } from "@playwright/test";
import { swipeRow } from "./list-row-helpers";
import {
  PHONE,
  createProject,
  openSecondDevice,
  projectRow,
  projectRows,
  signInReady,
  t,
  undoToast,
  watchThirdPartyRequests,
} from "./code-projects-helpers";

test.use(PHONE);

/**
 * SC-004: a project's link is the owner's own server; Muni never contacts it, nor any host but
 * its own origin, in any project flow. (Creation, a note and the link tap: code-projects-today.)
 */
test("every project flow stays on the app's origin, on both devices (020 SC-004)", async ({
  page,
  browser,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const thirdParty = watchThirdPartyRequests(page, origin);
  await signInReady(page);
  await page.goto("/projects");
  await createProject(page, { name: "Carnet", url: "https://forge.example/someone/carnet" });
  await expect(page.getByRole("heading", { level: 1, name: "Carnet" })).toBeVisible();

  // Days, a past day, rename, links picker, archive and unarchive.
  await page.getByTestId("project-today").click();
  await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("project-yesterday").click();
  await expect(page.getByTestId("project-day-row")).toHaveCount(2);
  await page.getByTestId("project-menu").click();
  await page.getByTestId("project-menu-edit").click();
  await page.getByTestId("project-name").fill("Carnet de code");
  await page.getByTestId("project-submit").click();
  await expect(page.getByRole("heading", { level: 1, name: "Carnet de code" })).toBeVisible();
  await page.getByTestId("project-link-picker").click();
  await page.getByTestId("link-picker").getByRole("searchbox").fill("carnet");
  await page.getByTestId("link-picker-done").click();
  await page.getByTestId("project-menu").click();
  await page.getByTestId("project-menu-archive").click();
  const archivedLabel = page.getByText(t("codeProjects.page.archived"), { exact: true });
  await expect(archivedLabel).toBeVisible();
  await page.getByTestId("project-menu").click();
  await page.getByTestId("project-menu-unarchive").click();
  await expect(archivedLabel).toHaveCount(0);

  // The screens that read projects: Aujourd'hui, Récap, fil de vie, search.
  await page.goto("/");
  await expect(page.getByTestId("today-projects")).toContainText("Carnet de code");
  await page.goto("/recap");
  await expect(page.getByRole("main")).toBeVisible();
  await page.goto("/souvenirs");
  await expect(page.getByTestId("timeline-filter-code")).toBeVisible();
  await page.goto("/search");
  await page.getByPlaceholder(t("search.placeholder")).fill("carnet");
  await expect(page.getByTestId("search-result-project")).toHaveCount(1);

  // A second device pulls the project; the first deletes it, with undo, then for good.
  const other = await openSecondDevice(browser, page);
  const otherThirdParty = watchThirdPartyRequests(other, origin);
  await other.goto("/projects");
  await expect(projectRow(other, "Carnet de code")).toBeVisible({ timeout: 20_000 });
  await other.getByRole("link", { name: "Carnet de code", exact: true }).click();
  await expect(other.getByTestId("project-day-row")).toHaveCount(2);
  await other.context().close();

  await page.goto("/projects");
  await swipeRow(projectRow(page, "Carnet de code"), "left");
  await undoToast(page)
    .getByRole("button", { name: t("action.cancel") })
    .click();
  await expect(projectRows(page)).toHaveCount(1);
  await swipeRow(projectRow(page, "Carnet de code"), "left");
  await expect(page.getByTestId("projects-empty")).toBeVisible();

  expect(thirdParty).toEqual([]);
  expect(otherThirdParty).toEqual([]);
});
