import { expect, test, type Locator, type Page } from "@playwright/test";

import { seedFitnessSessionLibrary } from "./fitness-helpers";
import { addItem, openItem, signIn, t } from "./list-helpers";

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const bottomBar = (page: Page) => page.getByRole("navigation", { name: t("nav.bottom") });
const sidebar = (page: Page) => page.getByRole("complementary", { name: t("nav.sidebar") });

/** Exactly one slot of the bar carries aria-current, and it is `testId`. */
async function expectActiveSlot(bar: Locator, testId: string): Promise<void> {
  await expect(bar.getByTestId(testId)).toHaveAttribute("aria-current", "page");
  await expect(bar.locator("[aria-current=page]")).toHaveCount(1);
}

/** Pratiques: amended ui-routes (owner decision, 2026-12-10). */
test.describe("navigation (016)", () => {
  test("the bottom bar reaches every practice in one tap from Pratiques", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page);

    const bar = bottomBar(page);
    await expect(bar.getByRole("link")).toHaveText([
      t("nav.today"),
      t("nav.library"),
      t("memories.nav"),
      t("nav.practices"),
    ]);
    await expect(bar.getByTestId("nav-quick-add")).toBeVisible();
    await expectActiveSlot(bar, "nav-slot-today");

    const practices: [string, RegExp][] = [
      ["fitness", /\/fitness$/],
      ["music-practice", /\/music-practice\/compositions$/],
      ["plants", /\/plants$/],
      ["projects", /\/projects$/],
    ];
    for (const [key, url] of practices) {
      await bar.getByTestId("nav-slot-pratiques").click();
      await expect(page).toHaveURL(/\/pratiques$/);
      await expect(
        page.getByRole("heading", { name: t("practices.title"), level: 1 }),
      ).toBeVisible();
      await expectActiveSlot(bar, "nav-slot-pratiques");
      await page.getByTestId(`practice-entry-${key}`).click();
      await expect(page).toHaveURL(url);
      await expectActiveSlot(bar, "nav-slot-pratiques");
    }

    // The Sport header still leads to its own settings.
    await page.goto("/fitness");
    await page.getByRole("link", { name: t("fitness.settings.open") }).click();
    await expect(page).toHaveURL(/\/fitness\/settings$/);
    await expectActiveSlot(bar, "nav-slot-pratiques");
  });

  test("Pratiques tells what happened last, from the device", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page);
    const bar = bottomBar(page);

    // Nothing yet: each row keeps its hint.
    await bar.getByTestId("nav-slot-pratiques").click();
    await expect(page.getByTestId("practice-entry-music-practice")).toContainText(
      t("practices.musicPractice.hint"),
    );
    await expect(page.getByTestId("practice-entry-plants")).toContainText(
      t("practices.plants.hint"),
    );

    // A plant with no watering is counted; once watered, the line says when.
    await page.getByTestId("practice-entry-plants").click();
    await page.getByTestId("plant-quick-add-input").fill("Monstera");
    await page.getByTestId("plant-quick-add-submit").click();
    await expect(page.getByRole("link", { name: "Monstera" })).toBeVisible();
    await bar.getByTestId("nav-slot-pratiques").click();
    await expect(page.getByTestId("practice-entry-plants")).toContainText("1 plante");

    await page.getByTestId("practice-entry-plants").click();
    await page.getByRole("link", { name: "Monstera" }).click();
    await page.getByTestId("plant-water-button").click();
    await expect(page.getByTestId("plant-last-watered")).toContainText(
      t("plants.lastWatered.today"),
    );
    await bar.getByTestId("nav-slot-pratiques").click();
    await expect(page.getByTestId("practice-entry-plants")).toContainText(
      t("practices.plants.last").replace("{when}", t("date.today")),
    );

    // A workout in progress: the Sport row offers to resume it and leads straight there.
    await seedFitnessSessionLibrary(page, "Haut du corps");
    await page.getByTestId("fitness-free-workout").click();
    await expect(page).toHaveURL(/\/fitness\/workout\/[^/]+$/);
    const workoutUrl = page.url();
    await bar.getByTestId("nav-slot-pratiques").click();
    const fitness = page.getByTestId("practice-entry-fitness");
    await expect(fitness).toContainText(t("practices.fitness.ongoing"));
    await fitness.click();
    await expect(page).toHaveURL(workoutUrl);

    // Finished, it becomes the last session.
    await page.getByTestId("fitness-workout-complete").click();
    await expect(page.getByTestId("fitness-workout-finished")).toBeVisible();
    await bar.getByTestId("nav-slot-pratiques").click();
    await expect(fitness).toContainText(
      t("practices.fitness.last").replace("{when}", t("date.today")),
    );
    await expect(fitness).toHaveAttribute("href", "/fitness");
  });

  test("Souvenirs holds Récap and the statistics, Bibliothèque the search", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page);
    const bar = bottomBar(page);

    const lookBack: [string, string, RegExp][] = [
      ["recap", t("recap.nav"), /\/recap$/],
      ["books-insights", t("lookBack.booksInsights"), /\/books\/insights$/],
      ["movies-insights", t("lookBack.moviesInsights"), /\/movies\/insights$/],
    ];
    for (const [key, name, url] of lookBack) {
      await bar.getByTestId("nav-slot-souvenirs").click();
      await expect(page).toHaveURL(/\/souvenirs$/);
      // Short tiles on a phone (« Lecture »), full names for assistive tech.
      const tile = page
        .getByRole("region", { name: t("lookBack.title") })
        .getByTestId(`look-back-${key}`);
      await expect(tile).toHaveAccessibleName(name);
      await tile.click();
      await expect(page).toHaveURL(url);
      await expectActiveSlot(bar, "nav-slot-souvenirs");
    }

    await bar.getByTestId("nav-slot-souvenirs").click();
    await page.getByTestId("progression-tab-goals").click();
    await expect(page).toHaveURL(/\/progression$/);
    await expectActiveSlot(bar, "nav-slot-souvenirs");

    await bar.getByTestId("nav-slot-library").click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("heading", { name: t("library.title"), level: 1 })).toBeVisible();
    await page.getByTestId("library-search").click();
    await expect(page).toHaveURL(/\/search$/);
    await expectActiveSlot(bar, "nav-slot-library");

    await bar.getByTestId("nav-slot-library").click();
    await page.getByTestId("library-entry-books").click();
    await expect(page).toHaveURL(/\/lists\/books$/);
    await expectActiveSlot(bar, "nav-slot-library");
  });

  test("Réglages is the gear of Aujourd'hui, inside a 44 px target", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page);
    const bar = bottomBar(page);

    const gear = page.getByTestId("today-settings");
    await expect(gear).toHaveAccessibleName(t("nav.settings"));
    const box = await gear.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    // Top right of the screen, beside the greeting.
    expect(box!.x + box!.width).toBeGreaterThan(PHONE.width - 24);

    await gear.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { name: t("settings.title"), level: 1 })).toBeVisible();
    // Reached from Aujourd'hui, so the bar points back there.
    await expectActiveSlot(bar, "nav-slot-today");
  });

  test("/more, the old Plus hub, lands on Pratiques", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page);
    await page.goto("/more");
    await expect(page).toHaveURL(/\/pratiques$/);
    await expect(page.getByRole("heading", { name: t("practices.title"), level: 1 })).toBeVisible();
    await expectActiveSlot(bottomBar(page), "nav-slot-pratiques");
  });

  test("desktop sidebar mirrors the tree, Réglages at its foot", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await signIn(page);
    const side = sidebar(page);
    await expect(side.getByTestId("sidebar-quick-add")).toBeVisible();
    // Phones only: the sidebar has Réglages.
    await expect(page.getByTestId("today-settings")).toBeHidden();

    const current = side.locator("[aria-current=page]");
    const routes: [string, RegExp][] = [
      [t("nav.search"), /\/search$/],
      [t("library.movies"), /\/lists\/movies$/],
      [t("recap.nav"), /\/recap$/],
      [t("lookBack.booksInsights"), /\/books\/insights$/],
      [t("lookBack.moviesInsights"), /\/movies\/insights$/],
      [t("fitness.nav"), /\/fitness$/],
      [t("practices.musicPractice"), /\/music-practice\/compositions$/],
      [t("plants.nav"), /\/plants$/],
    ];
    for (const [name, url] of routes) {
      const link = side.getByRole("link", { name, exact: true });
      await link.click();
      await expect(page).toHaveURL(url);
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(current).toHaveCount(1);
    }

    await side.getByRole("link", { name: t("nav.practices"), exact: true }).click();
    await expect(page).toHaveURL(/\/pratiques$/);
    await expect(page.getByRole("heading", { name: t("practices.title"), level: 1 })).toBeVisible();
    await side.getByRole("link", { name: t("memories.nav"), exact: true }).click();
    await expect(page).toHaveURL(/\/souvenirs$/);
    await page.getByTestId("memories-tab-list").click();
    await expect(side.getByRole("link", { name: t("memories.nav"), exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Réglages: a quiet link below the navigation, right above the sync status line.
    const settings = side.getByTestId("sidebar-settings");
    const lastPractice = side.getByRole("link", { name: t("plants.nav"), exact: true });
    expect((await settings.boundingBox())!.y).toBeGreaterThan(
      (await lastPractice.boundingBox())!.y,
    );
    await settings.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(settings).toHaveAttribute("aria-current", "page");
    await expect(current).toHaveCount(1);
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
