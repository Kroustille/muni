import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  closeQuickAdd,
  locators,
  quickAdd,
  quickAddAddButton,
  readLocalItem,
  signIn,
  t,
} from "./list-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const JACARANDA = {
  isbn: "9782246831761",
  title: "Jacaranda",
  author: "Gaël Faye",
  publicationYear: 2024,
  publisher: "Grasset",
};

async function mockCatalogs(page: Page, books: unknown[] = [JACARANDA]): Promise<void> {
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route("**/api/books/search*", (route) => route.fulfill(json({ results: books })));
  await page.route("**/api/books/lookup*", (route) =>
    route.fulfill(json({ ...JACARANDA, pageCount: 288, workId: "OL123W" })),
  );
  await page.route("**/api/movies/search*", (route) => route.fulfill(json({ results: [] })));
  await page.route("**/api/music/artists/search*", (route) => route.fulfill(json({ results: [] })));
  await page.route("**/api/music/tracks/search*", (route) => route.fulfill(json({ results: [] })));
}

async function tap(locator: Locator, taps: { count: number }): Promise<void> {
  taps.count += 1;
  await locator.click();
}

test.describe("quick-add (016 US3)", () => {
  test("SC-001: a catalog book from Aujourd'hui as « Lu » in 3 taps, then « Déjà dans ta bibliothèque »", async ({
    page,
  }) => {
    await mockCatalogs(page);
    await signIn(page);
    const taps = { count: 0 };

    await tap(page.getByTestId("today-capture"), taps);
    await expect(quickAdd.chip(page, "all")).toHaveAttribute("aria-pressed", "true");
    await expect(quickAdd.input(page)).toBeFocused();
    await quickAdd.input(page).fill("jacaranda");

    const row = quickAdd.catalogRows(page, "book").first();
    await expect(row).toContainText("Gaël Faye · 2024 · Grasset");
    await tap(quickAddAddButton(row), taps);
    await expect(row).toHaveAttribute("data-state", "added");
    await expect(row).toContainText(t("quickAdd.added"));
    await expect(quickAdd.status(row, "to_read")).toHaveAttribute("aria-selected", "true");

    await tap(quickAdd.status(row, "read"), taps);
    await expect(quickAdd.status(row, "read")).toHaveAttribute("aria-selected", "true");
    expect(taps.count).toBeLessThanOrEqual(3);
    expect(await readLocalItem(page, "Jacaranda")).toMatchObject({
      status: "read",
      isbn: JACARANDA.isbn,
      workId: "OL123W",
      pageCount: 288,
    });

    // The same hit now reads « Déjà dans ta bibliothèque » and opens the item.
    await closeQuickAdd(page);
    await page.getByTestId("today-capture").click();
    await quickAdd.input(page).fill("jacaranda");
    await expect(quickAdd.sheet(page).getByText(t("quickAdd.group.local"))).toBeVisible();
    const existing = quickAdd.catalogRows(page, "book").first();
    await expect(existing).toHaveAttribute("data-state", "exists");
    await expect(existing).toContainText(t("quickAdd.exists"));
    await existing.getByRole("link").click();
    await expect(page).toHaveURL(/\/items\/[^/?]+$/);
    await expect(quickAdd.sheet(page)).toHaveCount(0);
  });

  test("SC-002: three courses in a row take 4 taps and the field keeps focus", async ({ page }) => {
    await signIn(page);
    const taps = { count: 0 };

    await tap(locators.quickAddButton(page), taps);
    for (const title of ["lait", "œufs", "pain"]) {
      await quickAdd.input(page).fill(title);
      await tap(quickAddAddButton(quickAdd.manualRow(page, "shopping")), taps);
      await expect(quickAdd.shoppingAdded(page)).toContainText(title);
      await expect(quickAdd.input(page)).toHaveValue("");
      await expect(quickAdd.input(page)).toBeFocused();
    }
    expect(taps.count).toBeLessThanOrEqual(4);
    await expect(quickAdd.shoppingAdded(page)).toContainText(t("quickAdd.shoppingAdded_other"));

    await closeQuickAdd(page);
    await page.goto("/lists/shopping");
    for (const title of ["lait", "œufs", "pain"]) {
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    }
  });

  test("SC-002: a souvenir dated today in 2 taps, with « Compléter »", async ({ page }) => {
    await signIn(page);
    const taps = { count: 0 };
    await tap(locators.quickAddButton(page), taps);
    await expect(quickAdd.chip(page, "souvenir")).toBeVisible();
    await quickAdd.input(page).fill("Concert au Zénith");
    const row = quickAdd.manualRow(page, "souvenir");
    await expect(row).toContainText("Souvenir « Concert au Zénith »");
    await tap(quickAddAddButton(row), taps);
    await expect(row).toHaveAttribute("data-state", "added");
    expect(taps.count).toBeLessThanOrEqual(2);
    await expect(quickAdd.complete(row)).toHaveAttribute("href", /\/souvenirs\/.+/);
    await closeQuickAdd(page);

    // The souvenir is now a local match, and opens its detail page.
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("zenith");
    const match = quickAdd
      .sheet(page)
      .locator("[data-testid=quick-add-result][data-local=souvenir]");
    await expect(match).toHaveCount(1);
    await expect(match).toContainText("Concert au Zénith");
    await match.getByRole("link").click();
    await expect(page).toHaveURL(/\/souvenirs\/[^/]+$/);
    await expect(page.getByText("Concert au Zénith").first()).toBeVisible();
  });

  test("Souvenirs presets the Souvenir chip", async ({ page }) => {
    await signIn(page);
    await page.goto("/souvenirs");
    await locators.quickAddButton(page).click();
    await expect(quickAdd.chip(page, "souvenir")).toHaveAttribute("aria-pressed", "true");
    await quickAdd.input(page).fill("Pique-nique");
    await expect(quickAdd.manualRows(page)).toHaveCount(1);
    await expect(quickAdd.manualRow(page, "souvenir")).toBeVisible();
  });

  test("offline: a calm line replaces the catalogs and a title-only book still adds", async ({
    page,
    context,
  }) => {
    await signIn(page);
    // The app itself must have arrived before the network goes.
    await expect(locators.quickAddButton(page)).toBeVisible();
    await context.setOffline(true);
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("Hypérion");
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.offline"));
    await expect(quickAdd.manualRows(page)).not.toHaveCount(0);

    const row = quickAdd.manualRow(page, "book");
    await expect(row).toContainText("Livre « Hypérion » sans fiche");
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added");
    await expect(quickAdd.status(row, "to_read")).toHaveAttribute("aria-selected", "true");

    // Still offline (no route change): the book is now « Déjà chez toi ».
    await closeQuickAdd(page);
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("hyp");
    await expect(
      quickAdd.sheet(page).locator("[data-testid=quick-add-result][data-local=book]"),
    ).toContainText("Hypérion");
  });

  test("a catalog failure keeps title-only rows with a neutral line", async ({ page }) => {
    await page.route("**/api/**/search*", (route) =>
      route.fulfill({
        status: 502,
        contentType: "application/json",
        body: '{"error":"provider_error"}',
      }),
    );
    await signIn(page);
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("Dune");
    await expect(quickAdd.catalogStatus(page)).toHaveText(t("quickAdd.unavailable"));
    await expect(quickAdd.manualRow(page, "movie")).toBeVisible();
  });

  test("Livres presets the Livre chip; Tout elsewhere", async ({ page }) => {
    await signIn(page);
    await page.goto("/lists/books");
    await locators.quickAddButton(page).click();
    await expect(quickAdd.chip(page, "book")).toHaveAttribute("aria-pressed", "true");
    await closeQuickAdd(page);

    await page.goto("/library");
    await locators.quickAddButton(page).click();
    await expect(quickAdd.chip(page, "all")).toHaveAttribute("aria-pressed", "true");
  });

  test("an ISBN typed in the field is looked up once, then added without the network", async ({
    page,
  }) => {
    await mockCatalogs(page);
    await signIn(page);
    await locators.quickAddButton(page).click();
    await quickAdd.input(page).fill("978-2-246-83176-1");
    await expect(quickAdd.catalogRows(page, "book")).toHaveCount(1);
    await expect(quickAdd.catalogRows(page, "book")).toContainText("Jacaranda");

    // From here the catalog never answers: the record found is enough to save the book.
    await page.route("**/api/books/lookup*", () => {});
    const row = quickAdd.catalogRows(page, "book").first();
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added", { timeout: 2000 });
  });
});

test.describe("quick-add on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the barcode button is in the field under Tout and Livre", async ({ page }) => {
    await signIn(page);
    await page.getByTestId("nav-quick-add").click();
    const scan = quickAdd.sheet(page).getByRole("button", { name: t("quickAdd.scan") });
    await expect(scan).toBeVisible();
    await quickAdd.chip(page, "movie").click();
    await expect(scan).toHaveCount(0);
    await quickAdd.chip(page, "book").click();
    await expect(scan).toBeVisible();
    await scan.click();
    await expect(page.getByRole("dialog", { name: t("books.scan.title") })).toBeVisible();
  });
});
