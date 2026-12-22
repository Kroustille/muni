import { expect, test, type Page } from "@playwright/test";
import { addItem, openItem, openList } from "./list-helpers";
import { PHONE, createProject, openSecondDevice, signInReady, t } from "./code-projects-helpers";
import { closePicker } from "./people-places-helpers";

test.use(PHONE);

const projectLinked = (page: Page) => page.getByTestId("project-linked");
const picker = (page: Page) => page.getByTestId("link-picker");
const souvenirSheet = (page: Page) => page.getByTestId("souvenir-sheet");

async function addSouvenir(page: Page, title: string): Promise<void> {
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  await souvenirSheet(page).getByLabel(t("field.title"), { exact: true }).fill(title);
  await souvenirSheet(page).getByTestId("souvenir-submit").click();
  await expect(souvenirSheet(page)).toHaveCount(0);
}

async function openBook(page: Page, title: string): Promise<void> {
  await openList(page, "books");
  await openItem(page, title);
}

test.describe("Projets de code: links and search (020 US6)", () => {
  test("a souvenir and a book link to a project; Liés shows them on both sides and devices", async ({
    page,
    browser,
  }) => {
    await signInReady(page);
    await addItem(page, "book", "Clean Code");
    await addSouvenir(page, "Hackathon de printemps");
    await page.goto("/projects");
    await createProject(page, { name: "Carnet de code" });
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    const projectUrl = page.url();

    // From the project: « Relier à… » › Livres › Clean Code.
    await projectLinked(page).getByTestId("project-link-picker").click();
    await expect(picker(page)).toBeVisible();
    await expect(picker(page).getByTestId("link-picker-kind-souvenir")).toBeVisible();
    await picker(page).getByTestId("link-picker-kind-book").click();
    await picker(page).getByRole("searchbox").fill("clean");
    await picker(page).getByTestId("link-picker-result").filter({ hasText: "Clean Code" }).click();
    await picker(page).getByTestId("link-picker-done").click();
    await expect(picker(page)).toHaveCount(0);
    await expect(projectLinked(page).getByTestId("linked-row")).toHaveText([/Clean Code/]);

    // From the souvenir: its picker offers projects.
    await page.goto("/souvenirs/liste");
    await page.getByTestId("souvenir-card").filter({ hasText: "Hackathon de printemps" }).click();
    await expect(page).toHaveURL(/\/souvenirs\/[^/]+$/);
    await page.getByTestId("souvenir-link-picker").click();
    await picker(page).getByTestId("link-picker-kind-code_project").click();
    await picker(page).getByRole("searchbox").fill("CARNET");
    await picker(page)
      .getByTestId("link-picker-result")
      .filter({ hasText: "Carnet de code" })
      .click();
    // 028: on the souvenir's page each pick is saved at once.
    await closePicker(page);
    await expect(page.getByRole("main")).toContainText("Carnet de code");

    // The project's Liés shows the souvenir (incoming) and the book (outgoing), after a reload.
    await page.goto(projectUrl);
    await page.reload();
    await expect(projectLinked(page).getByTestId("linked-row")).toHaveCount(2);
    await expect(projectLinked(page)).toContainText("Hackathon de printemps");
    await expect(projectLinked(page)).toContainText("Clean Code");

    // The book's Liés shows the project.
    await openBook(page, "Clean Code");
    await expect(
      page
        .getByTestId("detail-linked")
        .getByTestId("linked-row")
        .filter({ hasText: "Carnet de code" }),
    ).toHaveAttribute("href", new URL(projectUrl).pathname);

    // A second device sees the same links once synced.
    const other = await openSecondDevice(browser, page);
    await other.goto(projectUrl);
    await expect(projectLinked(other).getByTestId("linked-row")).toHaveCount(2, {
      timeout: 20_000,
    });
    await other.context().close();

    // The book is deleted: the project keeps « Élément supprimé », removable from the picker.
    await openBook(page, "Clean Code");
    await page.getByTestId("detail-delete").click();
    await expect(page).toHaveURL(/\/lists\/books$/);
    await page.goto(projectUrl);
    await expect(projectLinked(page).getByTestId("linked-row-missing")).toHaveCount(1);
    await expect(projectLinked(page).getByTestId("linked-row-missing")).toContainText(
      t("links.missing"),
    );
    await projectLinked(page).getByTestId("project-link-picker").click();
    await picker(page)
      .getByRole("button", {
        name: t("links.picker.remove").replace("{title}", t("links.missing")),
      })
      .click();
    await picker(page).getByTestId("link-picker-done").click();
    await expect(projectLinked(page).getByTestId("linked-row-missing")).toHaveCount(0);
    await expect(projectLinked(page).getByTestId("linked-row")).toHaveText([
      /Hackathon de printemps/,
    ]);
  });

  test("global search finds a project by name, ignoring case, in « Projets »", async ({ page }) => {
    await signInReady(page);
    await page.goto("/projects");
    await createProject(page, { name: "Carnet de recettes" });
    await expect(page).toHaveURL(/\/projects\/[^/]+$/);
    const projectPath = new URL(page.url()).pathname;

    await page.goto("/search");
    await page.getByPlaceholder(t("search.placeholder")).fill("CARNET");
    const group = page.getByTestId("search-projects");
    await expect(
      page.getByRole("heading", { level: 2, name: t("search.group.codeProjects") }),
    ).toBeVisible();
    await expect(group.getByTestId("search-result-project")).toHaveCount(1);
    await group.getByRole("link", { name: "Carnet de recettes" }).click();
    await expect(page).toHaveURL(projectPath);
  });
});
