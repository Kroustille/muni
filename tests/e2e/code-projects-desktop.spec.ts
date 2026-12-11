import { expect, test } from "@playwright/test";
import { localDay, projectRow, seedCodeProjects, signInReady, t } from "./code-projects-helpers";

test.use({ viewport: { width: 1280, height: 800 } });

test("desktop: the sidebar lists Projets under Pratiques; list and page at 1280 px (020 T2064)", async ({
  page,
}) => {
  await signInReady(page);
  await seedCodeProjects(page, [
    { name: "Carnet de recettes", days: [localDay(-1), localDay(-2)] },
    { name: "Outil de budget", days: [localDay(-5)] },
  ]);
  // The seed goes to the server: a reload pulls it onto the device (like the other 020 specs).
  await page.reload();
  const side = page.getByRole("complementary", { name: t("nav.sidebar") });
  const projects = side.getByRole("link", { name: t("codeProjects.nav"), exact: true });
  await expect(projects).toBeVisible();
  const practices = side.getByRole("link", { name: t("nav.practices"), exact: true });
  expect((await projects.boundingBox())!.y).toBeGreaterThan((await practices.boundingBox())!.y);

  await projects.click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(projects).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { level: 1, name: t("codeProjects.list.title") }),
  ).toBeVisible();
  await expect(projectRow(page, "Carnet de recettes")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("project-row")).toHaveCount(2);

  await projectRow(page, "Carnet de recettes").getByRole("link").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Carnet de recettes" })).toBeVisible();
  await expect(page.getByTestId("project-day-row")).toHaveCount(2);
  await expect(page.getByTestId("project-today")).toBeVisible();
  // The page keeps a readable measure on a wide screen.
  const main = await page.getByRole("main").boundingBox();
  expect(main!.width).toBeLessThan(1000);
});
