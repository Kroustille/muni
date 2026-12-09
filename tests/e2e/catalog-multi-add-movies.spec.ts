import { expect, test } from "@playwright/test";
import {
  closeQuickAdd,
  fillQuickAdd,
  locators,
  openList,
  openQuickAdd,
  quickAdd,
  quickAddAddButton,
  signIn,
} from "./list-helpers";
import { openListTab } from "./list-row-helpers";

// Serwist routes /api/* through the service worker, which bypasses page.route mocks.
test.use({ serviceWorkers: "block" });

const HITS = [
  {
    wikidataId: "Q193048",
    title: "Amélie",
    releaseYear: 2001,
    imdbId: "tt0211915",
    mediaKind: "film",
  },
  { wikidataId: "Q23013776", title: "Dix pour cent", releaseYear: 2015, mediaKind: "series" },
];

test.describe("catalog multi-add movies", () => {
  test("films and series are added one tap each, each with its own status choice", async ({
    page,
  }) => {
    await page.route("**/api/movies/search*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: HITS }),
      }),
    );
    await page.route("**/api/movies/entity*", (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: '{"error":"not_found"}',
      }),
    );

    await signIn(page);
    await openList(page, "movies");
    await openQuickAdd(page, "movie");
    await fillQuickAdd(page, "cinema");
    const rows = quickAdd.catalogRows(page, "movie");
    await expect(rows).toHaveCount(2);
    await quickAddAddButton(rows.nth(0)).click();
    await expect(rows.nth(0)).toHaveAttribute("data-state", "added");
    await quickAddAddButton(rows.nth(1)).click();
    await expect(rows.nth(1)).toHaveAttribute("data-state", "added");
    // A film has no « En cours »; a series does.
    await expect(quickAdd.status(rows.nth(0), "in_progress")).toHaveCount(0);
    await expect(quickAdd.status(rows.nth(1), "in_progress")).toBeVisible();
    await quickAdd.status(rows.nth(0), "watched").click();
    await expect(quickAdd.status(rows.nth(0), "watched")).toHaveAttribute("aria-selected", "true");
    await closeQuickAdd(page);

    // « Vu » and « À voir » sit under different list tabs; « Tous » shows both.
    await openListTab(page, "all");
    await expect(locators.itemLink(page, "Amélie").first()).toBeVisible();
    await expect(locators.itemLink(page, "Dix pour cent").first()).toBeVisible();
  });
});
