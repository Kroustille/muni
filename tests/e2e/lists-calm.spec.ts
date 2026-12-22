import { expect, test, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";
import { signIn } from "./list-helpers";
import {
  openFilters,
  openListTab,
  row,
  rows,
  seedItems,
  swipeRow,
  holdItemStore,
} from "./list-row-helpers";

/** 016 US4 — calm lists (FR-027–FR-031, SC-003), at the 390×844 reference phone. */
test.use({ viewport: { width: 390, height: 844 } });

const t = (key: keyof typeof fr): string => fr[key];

function readBooks(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    type: "book" as const,
    title: `Livre lu ${index + 1}`,
    author: `Autrice ${index + 1}`,
    status: "read",
    rating: (index % 5) + 1,
    fieldsUpdatedAt: { read: new Date(Date.UTC(2026, 10, 28 - index, 10)).toISOString() },
  }));
}

async function openBooks(page: Page): Promise<void> {
  await page.goto("/lists/books");
  await expect(page.getByRole("heading", { level: 1, name: t("list.books") })).toBeVisible();
}

test("SC-003: twelve read books show at least eight full rows, under only title, tabs and tools", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, readBooks(12));
  await openBooks(page);
  await openListTab(page, "read");
  await expect(rows(page)).toHaveCount(12);
  await expect(page.getByTestId("list-count")).toHaveText("12 livres");
  await expect(
    page.getByRole("heading", { name: `${t("list.group.recentlyDone.book")} · 12` }),
  ).toBeVisible();

  const nav = await page.getByRole("navigation", { name: t("nav.bottom") }).boundingBox();
  const visibleBottom = nav ? nav.y : 844;
  const boxes = await rows(page).evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: rect.height };
    }),
  );
  const fullyVisible = boxes.filter((box) => box.top >= 0 && box.bottom <= visibleBottom);
  expect(fullyVisible.length).toBeGreaterThanOrEqual(8);
  for (const box of boxes) expect(box.height).toBeLessThanOrEqual(64);

  // Above the first row: the title row (Ajouter, ⋯), five tabs (« Pas chez moi », 018), the
  // search field, Filtres.
  const firstRowTop = boxes[0]!.top;
  const controlsAbove = await page.locator("main").evaluate((main, limit) => {
    const controls = main.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea");
    return [...controls]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom <= limit;
      })
      .map(
        (element) =>
          element.getAttribute("role") ??
          element.getAttribute("data-testid") ??
          element.tagName.toLowerCase(),
      );
  }, firstRowTop);
  expect(controlsAbove.filter((kind) => kind === "tab")).toHaveLength(5);
  expect(controlsAbove).toContain("list-filters");
  expect(controlsAbove).toContain("list-menu");
  expect(controlsAbove).toContain("input");
  expect(controlsAbove).toHaveLength(9);

  // No status select, no sort select, no per-row delete button.
  await expect(page.locator("main select")).toHaveCount(0);
  await expect(page.getByRole("button", { name: t("action.delete"), exact: true })).toHaveCount(0);
});

test("Filtres shows the number of active filters and applies them", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [
    { type: "book", title: "Joyeux et lent", status: "to_read", mood: "joyeux", rating: 2 },
    { type: "book", title: "Sombre", status: "to_read", mood: "sombre" },
    { type: "book", title: "Joyeux aussi", status: "to_read", mood: "joyeux", rating: 5 },
  ]);
  await openBooks(page);
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByTestId("list-filters")).toHaveText(t("list.filters"));

  const sheet = await openFilters(page);
  await sheet.getByRole("button", { name: t("books.mood.joyeux") }).click();
  await sheet.getByRole("tab", { name: t("list.sort.field.rating") }).click();
  await sheet.getByRole("button", { name: t("list.filters.apply") }).click();
  await expect(sheet).toHaveCount(0);

  await expect(page.getByTestId("list-filters")).toHaveText(
    t("list.filters.count").replace("{count}", "2"),
  );
  await expect(row(page, "Sombre")).toHaveCount(0);
  await expect(rows(page).first()).toContainText("Joyeux aussi");
  await expect(rows(page)).toHaveCount(2);
});

test("swipe right moves a book to En cours, with Annuler", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [
    { type: "book", title: "Dune", author: "Frank Herbert", status: "to_read" },
    { type: "book", title: "1984", author: "George Orwell", status: "to_read" },
  ]);
  await openBooks(page);
  await expect(page.getByTestId("list-tab-to_read")).toHaveAttribute("aria-selected", "true");

  await swipeRow(row(page, "Dune"), "right");
  await expect(page.getByRole("status").filter({ hasText: "« Dune » : En cours" })).toBeVisible();
  await expect(row(page, "Dune")).toHaveCount(0);
  await page.getByRole("button", { name: t("action.cancel"), exact: true }).click();
  await expect(row(page, "Dune")).toBeVisible();

  await swipeRow(row(page, "Dune"), "right");
  await expect(row(page, "Dune")).toHaveCount(0);
  await openListTab(page, "reading");
  await expect(row(page, "Dune")).toBeVisible();
});

test("a status swipe the list shows is already saved, even with the app closed right after", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [{ type: "book", title: "Dune", status: "to_read" }]);
  await openBooks(page);
  await expect(row(page, "Dune")).toBeVisible();

  // The store is busy (a sync writing): the write waits, and the row waits for the write.
  await holdItemStore(page, 1_000);
  await swipeRow(row(page, "Dune"), "right");
  await expect(row(page, "Dune")).toHaveCount(0);
  await page.reload();

  await expect(page.getByRole("heading", { level: 1, name: t("list.books") })).toBeVisible();
  await openListTab(page, "reading");
  await expect(row(page, "Dune")).toBeVisible();
});

test("swipe left deletes with the undo toast", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [{ type: "book", title: "Bel-Ami", status: "to_read" }]);
  await openBooks(page);

  await swipeRow(row(page, "Bel-Ami"), "left");
  await expect(page.getByText(t("item.deleted"))).toBeVisible();
  await expect(row(page, "Bel-Ami")).toHaveCount(0);
  await page.getByRole("button", { name: t("action.undo") }).click();
  await expect(row(page, "Bel-Ami")).toBeVisible();
});

test("long-press opens the action sheet with the same choices", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [{ type: "book", title: "Les Années", status: "to_read" }]);
  await openBooks(page);

  const target = row(page, "Les Années");
  const box = await target.boundingBox();
  if (!box) throw new Error("row not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();

  const sheet = page.getByTestId("list-row-actions-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Les Années" })).toBeVisible();
  await expect(sheet.getByTestId("list-row-action-delete")).toBeVisible();
  await expect(page).toHaveURL(/\/lists\/books$/);
  await sheet.getByTestId("list-row-action-status-read").click();
  await expect(row(page, "Les Années")).toHaveCount(0);
  await openListTab(page, "read");
  await expect(row(page, "Les Années")).toBeVisible();
});

test("keyboard: the focused row reveals Actions with the status and delete choices", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [{ type: "book", title: "La Vie devant soi", status: "to_read" }]);
  await openBooks(page);

  const target = row(page, "La Vie devant soi");
  const actions = target.getByTestId("list-row-actions");
  await expect(actions).toHaveCSS("opacity", "0");
  await target.getByRole("link", { name: "La Vie devant soi" }).focus();
  await page.keyboard.press("Tab");
  await expect(actions).toBeFocused();
  await expect(actions).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");

  const sheet = page.getByTestId("list-row-actions-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("list-row-action-status-reading").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "« La Vie devant soi » : En cours" }),
  ).toBeVisible();
  await expect(target).toHaveCount(0);
});

test("the chosen tab is remembered after a reload", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [
    { type: "book", title: "En lecture", status: "reading" },
    { type: "book", title: "Fini", status: "read" },
  ]);
  await openBooks(page);
  await expect(page.getByTestId("list-tab-reading")).toHaveAttribute("aria-selected", "true");
  await openListTab(page, "read");
  await page.reload();
  await expect(page.getByTestId("list-tab-read")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "Fini")).toBeVisible();
  await expect(row(page, "En lecture")).toHaveCount(0);
});

test("En cours lists paused books in a second group, En pause", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [
    { type: "book", title: "Veiller sur elle", status: "reading", pageCount: 580, pagesRead: 212 },
    { type: "book", title: "Guerre et Paix", status: "paused" },
  ]);
  await openBooks(page);
  await expect(page.getByRole("heading", { name: `${t("list.group.active")} · 1` })).toBeVisible();
  await expect(page.getByRole("heading", { name: `${t("list.group.paused")} · 1` })).toBeVisible();
  await expect(row(page, "Veiller sur elle")).toContainText("37");
  await expect(
    page.getByTestId("list-group-paused").getByRole("link", { name: "Guerre et Paix" }),
  ).toBeVisible();
});

test("courses: swipe puts an item in the basket, Vider empties it with undo", async ({ page }) => {
  await signIn(page);
  await seedItems(page, [
    { type: "shopping", title: "Lait" },
    { type: "shopping", title: "Pain" },
    { type: "shopping", title: "Œufs", checked: true, quantity: "12" },
  ]);
  await page.goto("/lists/shopping");
  await expect(page.getByRole("heading", { name: `${t("list.group.cart")} · 1` })).toBeVisible();

  await swipeRow(row(page, "Lait"), "right");
  await expect(page.getByRole("heading", { name: `${t("list.group.cart")} · 2` })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Lait" })).toBeChecked();

  await page.getByTestId("list-cart-clear").click();
  await expect(page.getByText(t("item.deletedMany").replace("{count}", "2"))).toBeVisible();
  await expect(row(page, "Lait")).toHaveCount(0);
  await expect(row(page, "Pain")).toBeVisible();
  await page
    .getByTestId("undo-toast")
    .getByRole("button", { name: t("action.undo") })
    .click();
  await expect(row(page, "Œufs")).toBeVisible();
  await expect(row(page, "Lait")).toBeVisible();
});
