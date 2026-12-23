import { expect, test } from "@playwright/test";
import { swipeRow } from "./list-row-helpers";
import {
  PHONE,
  createProject,
  dayRow,
  localDay,
  projectRow,
  projectRows,
  projectSheet,
  signInReady,
  t,
  undoToast,
  watchThirdPartyRequests,
  writeDayNote,
} from "./code-projects-helpers";

test.use(PHONE);

const CARNET = "Carnet de recettes";

test.describe("Projets de code: « Avancé aujourd'hui » (020 US1)", () => {
  test("creates projects offline, records today by swipe with undo, sorts and keeps them", async ({
    page,
    context,
    baseURL,
  }) => {
    const thirdParty = watchThirdPartyRequests(page, new URL(baseURL!).origin);
    await signInReady(page);
    // Offline, a new project's page opens from the worker.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.goto("/projects");
    await expect(page.getByTestId("projects-empty")).toContainText(t("codeProjects.list.empty"));
    await expect(page.getByTestId("projects-count")).toHaveText("0 projet");

    await context.setOffline(true);

    // A name is enough; a blank one is refused.
    await page.getByTestId("projects-add").click();
    await projectSheet(page).getByTestId("project-submit").click();
    await expect(projectSheet(page).getByRole("alert")).toHaveText(
      t("codeProjects.field.nameRequired"),
    );
    await projectSheet(page).getByTestId("project-name").fill(CARNET);
    await projectSheet(page).getByTestId("project-submit").click();
    // It opens (020 US1-1), though offline and never opened before.
    await expect(page.getByRole("heading", { level: 1, name: CARNET })).toBeVisible();
    await page.goto("/projects");
    await expect(projectRow(page, CARNET)).toContainText(
      t("codeProjects.row.added").replace("{when}", "aujourd'hui"),
    );

    // A link proposes the name; a link without a scheme is pointed out on blur.
    await page.getByTestId("projects-add").click();
    const url = projectSheet(page).getByTestId("project-url");
    await url.fill("forge.example/x");
    await projectSheet(page).getByTestId("project-name").focus();
    await expect(projectSheet(page).getByRole("alert")).toHaveText(
      t("codeProjects.field.urlInvalid"),
    );
    await url.fill("https://forge.example/someone/outil-de-budget.git");
    await expect(projectSheet(page).getByTestId("project-name")).toHaveValue("outil-de-budget");
    await projectSheet(page).getByTestId("project-name").fill("Outil de budget");
    await projectSheet(page).getByTestId("project-submit").click();
    await expect(page.getByRole("heading", { level: 1, name: "Outil de budget" })).toBeVisible();
    await page.goto("/projects");
    await expect(projectRows(page)).toHaveCount(2);
    await expect(page.getByTestId("projects-count")).toHaveText("2 projets");

    // Swipe right: « Avancé aujourd'hui », with « Annuler ».
    await swipeRow(projectRow(page, CARNET), "right");
    await expect(undoToast(page)).toContainText(
      t("codeProjects.toast.recordedToday").replace("{name}", CARNET),
    );
    await expect(projectRow(page, CARNET).getByTestId("project-row-today")).toBeVisible();
    await undoToast(page)
      .getByRole("button", { name: t("action.cancel") })
      .click();
    await expect(projectRow(page, CARNET).getByTestId("project-row-today")).toHaveCount(0);

    await swipeRow(projectRow(page, CARNET), "right");
    await expect(projectRow(page, CARNET).getByTestId("project-row-today")).toBeVisible();
    await expect(undoToast(page)).toHaveCount(0, { timeout: 8_000 });
    // A second swipe the same day writes nothing and says so.
    await swipeRow(projectRow(page, CARNET), "right");
    await expect(
      page.getByRole("status").filter({ hasText: t("codeProjects.toast.alreadyToday") }),
    ).toBeVisible();

    // Most recently advanced first, then the others by creation.
    await expect(projectRows(page).first()).toContainText(CARNET);
    await expect(projectRow(page, CARNET)).toContainText(
      t("codeProjects.row.lastProgress").replace("{when}", "aujourd'hui"),
    );
    await context.setOffline(false);

    await page.reload();
    await expect(projectRows(page)).toHaveCount(2);
    await expect(projectRows(page).first()).toContainText(CARNET);
    await expect(projectRow(page, CARNET).getByTestId("project-row-today")).toBeVisible();

    // The page: « Avancé aujourd'hui » is already done; a second tap opens the note.
    await projectRow(page, CARNET).getByRole("link", { name: CARNET }).click();
    await expect(page.getByRole("heading", { level: 1, name: CARNET })).toBeVisible();
    const todayButton = page.getByTestId("project-today");
    await expect(todayButton).toHaveAttribute("aria-pressed", "true");
    await todayButton.click();
    // 028: it opens where it is read, in « Tes avancées ».
    await expect(dayRow(page, localDay()).getByTestId("edit-input")).toBeInViewport();
    // The second tap added no day (SC-003).
    await expect(page.getByTestId("project-summary")).toHaveText(
      "1 jour d'avancée, dont 1 ce mois-ci",
    );
    await expect(page.getByTestId("project-day-row")).toHaveCount(1);
    await writeDayNote(page, localDay(), "refonte du login");
    await expect(dayRow(page, localDay())).toContainText("refonte du login");
    await expect(page.getByTestId("project-today-note")).toHaveCount(0);
    await expect(page.getByTestId("project-link")).toHaveCount(0);

    // The link opens in a new tab, and only when tapped.
    await page.getByTestId("detail-back").click();
    await projectRow(page, "Outil de budget").getByRole("link").click();
    const link = page.getByTestId("project-link");
    await expect(page.getByTestId("project-link-address")).toHaveText(
      "forge.example/someone/outil-de-budget.git",
    );
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAccessibleName(
      t("codeProjects.page.linkNewTab").replace(
        "{link}",
        "forge.example/someone/outil-de-budget.git",
      ),
    );
    const today = page.getByTestId("project-today");
    await expect(today).toHaveAttribute("aria-pressed", "false");
    await today.click();
    await expect(today).toHaveAttribute("aria-pressed", "true");
    await expect(undoToast(page)).toContainText(
      t("codeProjects.toast.recordedToday").replace("{name}", "Outil de budget"),
    );
    await expect(page.getByTestId("project-today-note")).toHaveText(t("codeProjects.page.addNote"));

    await context.route("https://forge.example/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<title>forge</title>" }),
    );
    const popup = page.waitForEvent("popup");
    await link.click();
    await expect((await popup).url()).toBe("https://forge.example/someone/outil-de-budget.git");
    expect(thirdParty).toEqual([]);
  });

  test("a new project from Pratiques in three taps opens its page (SC-002)", async ({ page }) => {
    await signInReady(page);
    await page.goto("/pratiques");
    const entry = page.getByTestId("practice-entry-projects");
    await expect(entry).toContainText(t("codeProjects.activity.empty"));
    await entry.click();
    await createProject(page, { name: "Muni" });
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: "Muni" })).toBeVisible();
    await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("project-today").click();
    await page.getByTestId("nav-slot-pratiques").filter({ visible: true }).click();
    await expect(entry).toContainText(t("codeProjects.activity.today"));
  });
});
