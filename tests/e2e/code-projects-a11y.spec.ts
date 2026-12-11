import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import {
  PHONE,
  localDay,
  projectRow,
  projectRows,
  projectSheet,
  seedCodeProjects,
  signInReady,
  t,
} from "./code-projects-helpers";

test.use(PHONE);

/** No horizontal scroll: the screen reflows (WCAG 1.4.10). */
async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test("Projets reads well in light and dark, by keyboard, and at 200 % text (020 T2060)", async ({
  page,
}) => {
  await signInReady(page);
  await seedCodeProjects(page, [
    {
      name: "Carnet de recettes",
      url: "https://forge.example/someone/carnet",
      days: [localDay(-1), localDay(-3), localDay(-40)],
      notes: { [localDay(-1)]: "Import des recettes" },
    },
    { name: "Ancien outil", archived: true, days: [localDay(-90)] },
  ]);
  await page.goto("/projects");
  await page.reload();
  await expect(projectRows(page)).toHaveCount(1);
  await page.getByTestId("projects-archived-toggle").click();
  await expect(projectRows(page)).toHaveCount(2);
  await expectNoSeriousA11yViolations(page);

  // Focus comes back to « Ajouter » when its sheet closes.
  await page.getByTestId("projects-add").focus();
  await page.keyboard.press("Enter");
  await expect(projectSheet(page)).toBeVisible();
  await expect(projectSheet(page).getByLabel(t("codeProjects.field.name"))).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(projectSheet(page)).toHaveCount(0);
  await expect(page.getByTestId("projects-add")).toBeFocused();

  // The page: toggles say their state, the link names its new tab, the date input its label.
  await projectRow(page, "Carnet de recettes").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1, name: "Carnet de recettes" })).toBeVisible();
  await expect(page.getByTestId("project-today")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("project-yesterday")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("project-link")).toHaveAccessibleName(
    t("codeProjects.page.linkNewTab").replace("{link}", "forge.example/someone/carnet"),
  );
  await expectNoSeriousA11yViolations(page);

  await page.emulateMedia({ colorScheme: "light" });
  await page.getByTestId("project-other-day").focus();
  await page.keyboard.press("Enter");
  const picker = page.getByTestId("project-day-picker");
  await expect(picker.getByLabel(t("codeProjects.dayPicker.label"))).toBeVisible();
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=project-day-picker]" });
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(page.getByTestId("project-other-day")).toBeFocused();

  await page.getByTestId("project-menu").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("project-menu-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("project-menu")).toBeFocused();

  // 200 % text at 320 px: the page and the list reflow without a horizontal scroll.
  await page.setViewportSize({ width: 320, height: 640 });
  const bigText = "html { font-size: 200% !important; }";
  await page.addStyleTag({ content: bigText });
  await expect(page.getByTestId("project-today")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("detail-back").click();
  await page.addStyleTag({ content: bigText });
  await expect(projectRows(page).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});
