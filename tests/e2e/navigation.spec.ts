import { expect, test } from "@playwright/test";

import { addItem, openItem, signIn, t } from "./list-helpers";

test.describe("navigation (016)", () => {
  test("mobile bottom bar reaches Bibliothèque, Souvenirs and Plus", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);

    const bar = page.getByRole("navigation", { name: t("nav.bottom") });
    await expect(bar.getByRole("link")).toHaveText([
      t("nav.today"),
      t("nav.library"),
      t("memories.nav"),
      t("nav.more"),
    ]);
    await expect(bar.getByTestId("nav-quick-add")).toBeVisible();
    await expect(bar.getByTestId("nav-slot-today")).toHaveAttribute("aria-current", "page");

    await bar.getByTestId("nav-slot-library").click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("heading", { name: t("library.title"), level: 1 })).toBeVisible();
    await page.getByTestId("library-entry-books").click();
    await expect(page).toHaveURL(/\/lists\/books$/);
    await expect(bar.getByTestId("nav-slot-library")).toHaveAttribute("aria-current", "page");

    await bar.getByTestId("nav-slot-souvenirs").click();
    await expect(page).toHaveURL(/\/souvenirs$/);
    await page.getByTestId("progression-tab-goals").click();
    await expect(page).toHaveURL(/\/progression$/);
    await expect(bar.getByTestId("nav-slot-souvenirs")).toHaveAttribute("aria-current", "page");

    await bar.getByTestId("nav-slot-more").click();
    await expect(page).toHaveURL(/\/more$/);
    await page.getByTestId("more-entry-books-insights").click();
    await expect(page).toHaveURL(/\/books\/insights$/);
    await expect(bar.getByTestId("nav-slot-more")).toHaveAttribute("aria-current", "page");

    await bar.getByTestId("nav-slot-more").click();
    await page.getByTestId("more-entry-fitness").click();
    await expect(page).toHaveURL(/\/fitness$/);
    await page.getByRole("link", { name: t("fitness.settings.open") }).click();
    await expect(page).toHaveURL(/\/fitness\/settings$/);
  });

  test("desktop sidebar mirrors the tree with Ajouter on top", async ({ page }) => {
    await signIn(page);
    const sidebar = page.getByRole("complementary", { name: t("nav.sidebar") });
    await expect(sidebar.getByTestId("sidebar-quick-add")).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: t("library.movies"), exact: true }),
    ).toBeVisible();
    await expect(sidebar.getByRole("link", { name: t("more.booksInsights") })).toBeVisible();
    await sidebar.getByRole("link", { name: t("nav.library") }).click();
    await expect(page).toHaveURL(/\/library$/);
    await sidebar.getByRole("link", { name: t("nav.more") }).click();
    await expect(page).toHaveURL(/\/more$/);
    await expect(page.getByRole("heading", { name: t("more.title"), level: 1 })).toBeVisible();
  });

  test("item detail page names its list in the back link", async ({ page }) => {
    await signIn(page);
    const title = `Retour ${Date.now()}`;
    await page.goto("/lists/books");
    await addItem(page, "book", title);
    await openItem(page, title);

    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    const back = page.getByTestId("detail-back");
    await expect(back).toHaveAccessibleName(
      t("nav.backTo").replace("{destination}", t("list.books")),
    );
    await back.click();
    await expect(page).toHaveURL(/\/lists\/books$/);
  });
});
