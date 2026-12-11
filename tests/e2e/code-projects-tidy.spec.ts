import { expect, test } from "@playwright/test";
import { swipeRow } from "./list-row-helpers";
import {
  PHONE,
  createProject,
  projectRow,
  projectRows,
  projectSheet,
  signInReady,
  t,
  undoToast,
} from "./code-projects-helpers";

test.use(PHONE);

test.describe("Projets de code: rename, archive, delete (020 US3)", () => {
  test("renames, changes the link, archives with its history, then unarchives", async ({
    page,
  }) => {
    await signInReady(page);
    await page.goto("/projects");
    await createProject(page, { name: "Carnet", url: "https://forge.example/someone/carnet" });
    await expect(page.getByRole("heading", { level: 1, name: "Carnet" })).toBeVisible();
    await page.getByTestId("project-yesterday").click();
    await expect(page.getByTestId("project-day-row")).toHaveCount(1);

    // Modifier: name and link.
    await page.getByTestId("project-menu").click();
    await page.getByTestId("project-menu-edit").click();
    const sheet = projectSheet(page);
    await expect(sheet.getByRole("heading")).toHaveText(t("codeProjects.sheet.editTitle"));
    await expect(sheet.getByTestId("project-name")).toHaveValue("Carnet");
    await sheet.getByTestId("project-name").fill("Carnet de recettes");
    await sheet.getByTestId("project-url").fill("https://forge.example/someone/recettes");
    await sheet.getByTestId("project-submit").click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Carnet de recettes" })).toBeVisible();
    await expect(page.getByTestId("project-link")).toHaveText("forge.example/someone/recettes");

    // Archiver: the page says so, the list moves it under « Archivés · 1 ».
    await page.getByTestId("project-menu").click();
    await page.getByTestId("project-menu-archive").click();
    await expect(undoToast(page)).toContainText(
      t("codeProjects.toast.archived").replace("{name}", "Carnet de recettes"),
    );
    await expect(page.getByText(t("codeProjects.page.archived"), { exact: true })).toBeVisible();
    await page.getByTestId("detail-back").click();
    await expect(page.getByTestId("projects-empty")).toBeVisible();
    await expect(page.getByTestId("projects-count")).toHaveText("0 projet");
    const toggle = page.getByTestId("projects-archived-toggle");
    await expect(toggle).toHaveText(t("codeProjects.list.archived").replace("{count}", "1"));
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await projectRow(page, "Carnet de recettes").getByRole("link").click();
    await expect(page.getByTestId("project-day-row")).toHaveCount(1);

    // A tap on an archived project records it and keeps it archived.
    await page.getByTestId("project-today").click();
    await expect(page.getByTestId("project-day-row")).toHaveCount(2);
    await expect(page.getByText(t("codeProjects.page.archived"), { exact: true })).toBeVisible();

    await page.getByTestId("project-menu").click();
    await page.getByTestId("project-menu-unarchive").click();
    await expect(page.getByText(t("codeProjects.page.archived"), { exact: true })).toHaveCount(0);
    await page.getByTestId("detail-back").click();
    await expect(projectRows(page)).toHaveCount(1);
    await expect(page.getByTestId("projects-archived-toggle")).toHaveCount(0);
  });

  test("deletes by swipe with undo, and acts from the row's Actions with the keyboard", async ({
    page,
  }) => {
    await signInReady(page);
    await page.goto("/projects");
    await createProject(page, { name: "Outil de budget" });
    await page.getByTestId("detail-back").click();
    await createProject(page, { name: "Muni" });
    await page.getByTestId("detail-back").click();
    await expect(projectRows(page)).toHaveCount(2);

    await swipeRow(projectRow(page, "Muni"), "left");
    await expect(undoToast(page)).toContainText(
      t("codeProjects.toast.deleted").replace("{name}", "Muni"),
    );
    await expect(projectRows(page)).toHaveCount(1);
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(projectRows(page)).toHaveCount(2);
    await swipeRow(projectRow(page, "Muni"), "left");
    await expect(projectRows(page)).toHaveCount(1);
    await expect(page.getByTestId("projects-count")).toHaveText("1 projet");

    // Keyboard: the row link, then its « Actions » button.
    await projectRow(page, "Outil de budget").getByRole("link").focus();
    await page.keyboard.press("Tab");
    await expect(projectRow(page, "Outil de budget").getByTestId("list-row-actions")).toBeFocused();
    await page.keyboard.press("Enter");
    const actions = page.getByTestId("project-actions-sheet");
    await expect(actions).toBeVisible();
    await expect(actions.getByTestId("project-action-today")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await actions.getByTestId("project-action-yesterday").focus();
    await page.keyboard.press("Enter");
    await expect(actions).toHaveCount(0);
    await expect(undoToast(page)).toContainText(t("codeProjects.toast.recordedYesterday"));
    await expect(projectRow(page, "Outil de budget")).toContainText(
      t("codeProjects.row.lastProgress").replace("{when}", "hier"),
    );

    await projectRow(page, "Outil de budget").getByRole("link").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await actions.getByTestId("project-action-today").click();
    await expect(
      projectRow(page, "Outil de budget").getByTestId("project-row-today"),
    ).toBeVisible();

    await projectRow(page, "Outil de budget").getByRole("link").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(actions.getByTestId("project-action-yesterday")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await actions.getByTestId("project-action-archive").click();
    await expect(projectRows(page)).toHaveCount(0);
    await expect(page.getByTestId("projects-archived-toggle")).toHaveText(
      t("codeProjects.list.archived").replace("{count}", "1"),
    );
  });
});
