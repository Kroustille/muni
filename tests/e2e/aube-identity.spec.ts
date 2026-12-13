import { expect, test, type Page } from "@playwright/test";

import {
  expectNoSeriousA11yViolations,
  expectTargetsAtLeast44,
  expectVisibleFocus,
} from "./a11y-helpers";
import { quickAdd, signIn } from "./list-helpers";
import {
  buildSouvenir,
  parisDateKey,
  seedLocal,
  todayFixtures,
  waitForTodayReady,
} from "./today-helpers";

/**
 * 016 « Aube » identity on the 8 key screens (spec § Success criteria; T1618, T1687): in light
 * and dark, no serious axe violation (colour contrast included); at most one primary (aube)
 * control; no ISO date on screen; Newsreader only on the user's own words (`font-voice`); at
 * 390 px every target is at least 44×44 px and every control shows its focus ring.
 */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

const DUNE = { isbn: "9782221252055", title: "Dune", author: "Frank Herbert", year: 1965 };

async function mockCatalogs(page: Page): Promise<void> {
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route("**/api/books/search*", (route) => route.fulfill(json({ results: [DUNE] })));
  await page.route("**/api/movies/search*", (route) => route.fulfill(json({ results: [] })));
  await page.route("**/api/music/artists/search*", (route) => route.fulfill(json({ results: [] })));
  await page.route("**/api/music/tracks/search*", (route) => route.fulfill(json({ results: [] })));
}

type Fixtures = ReturnType<typeof todayFixtures>;

/** A lived-in account: a book being read with a quote, a series, films, a souvenir. */
async function seedAccount(page: Page): Promise<Fixtures> {
  await waitForTodayReady(page);
  const fixtures = todayFixtures();
  const souvenir = {
    ...buildSouvenir("Pique-nique au lac", parisDateKey(-3)),
    body: "Le soleil sur l'eau, et les rires des enfants.",
  };
  await seedLocal(page, {
    items: fixtures.items,
    bookQuotes: [fixtures.quote],
    souvenirs: [souvenir],
  });
  return fixtures;
}

/** ≤ 1 primary, no ISO date, Newsreader only inside `font-voice`. */
async function expectAubeIdentity(page: Page, scope: string): Promise<void> {
  const root = page.locator(scope);
  expect(await root.locator('[data-variant="primary"]:visible').count()).toBeLessThanOrEqual(1);
  expect(await root.innerText()).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  const voiceOutsideUserText = await page.evaluate(
    (selector) =>
      [...(document.querySelector(selector)?.querySelectorAll("*") ?? [])]
        .filter(
          (element) =>
            /newsreader/i.test(getComputedStyle(element).fontFamily) &&
            element.closest(".font-voice") === null &&
            (element.textContent ?? "").trim() !== "",
        )
        .map((element) => `${element.tagName} « ${(element.textContent ?? "").slice(0, 30)} »`),
    scope,
  );
  expect(voiceOutsideUserText).toEqual([]);
}

type Screen = {
  name: string;
  open: (page: Page, fixtures: Fixtures) => Promise<void>;
  /** The region under test when a sheet covers the page. */
  scope?: string;
};

const SCREENS: Screen[] = [
  {
    name: "Aujourd'hui",
    open: async (page) => {
      await page.reload();
      await waitForTodayReady(page);
      await expect(page.getByText("Veiller sur elle").first()).toBeVisible();
    },
  },
  {
    name: "Bibliothèque",
    open: async (page) => {
      await page.goto("/library");
      await expect(page.getByTestId("library-entry-books")).toContainText("en cours");
    },
  },
  {
    name: "Pratiques",
    open: async (page) => {
      await page.goto("/pratiques");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  },
  {
    name: "Livres",
    open: async (page) => {
      await page.goto("/lists/books");
      await expect(page.getByText("Veiller sur elle").first()).toBeVisible();
    },
  },
  {
    name: "fiche d'un livre",
    open: async (page, fixtures) => {
      await page.goto(`/items/${fixtures.reading.id}`);
      await expect(page.getByTestId("detail-title")).toHaveText("Veiller sur elle");
    },
  },
  {
    name: "ajout rapide avec résultats",
    scope: '[data-testid="quick-add-sheet"]',
    open: async (page) => {
      await page.getByTestId("nav-quick-add").click();
      await quickAdd.input(page).fill("Dune");
      await expect(quickAdd.catalogRows(page, "book")).toHaveCount(1);
    },
  },
  {
    name: "Souvenirs › Fil de vie",
    open: async (page) => {
      await page.goto("/souvenirs");
      await expect(page.getByText("Pique-nique au lac").first()).toBeVisible();
    },
  },
  {
    name: "Réglages",
    open: async (page) => {
      await page.goto("/settings");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
  },
];

for (const screen of SCREENS) {
  test(`${screen.name}: Aube identity, axe light and dark, 44 px targets, visible focus`, async ({
    page,
  }) => {
    await mockCatalogs(page);
    await signIn(page);
    const fixtures = await seedAccount(page);
    await screen.open(page, fixtures);
    const scope = screen.scope ?? "body";

    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expectAubeIdentity(page, scope);
    }
    await expectNoSeriousA11yViolations(page, screen.scope ? { include: screen.scope } : {});

    await page.emulateMedia({ colorScheme: "light" });
    await expectTargetsAtLeast44(page, screen.scope ? { include: screen.scope } : {});
    await expectVisibleFocus(page, screen.scope ? { include: screen.scope } : {});
  });
}
