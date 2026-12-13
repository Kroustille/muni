import { expect, test, type Page } from "@playwright/test";

import { recommendedByLabel } from "../../src/components/fields/labels";
import {
  closeQuickAdd,
  editItem,
  openItem,
  openList,
  openQuickAddType,
  quickAdd,
  quickAddAddButton,
  saveItem,
  signIn,
  t,
} from "./list-helpers";
import { addSouvenirPerson, addSouvenirPlace } from "./people-places-helpers";

/**
 * 017 SC-005 (T1744): people and places never leave the app. Across every people and places
 * flow, the browser talks to the app's own origin only, and the catalog and cover requests
 * (the ones the server forwards to outside catalogs) never carry a person's or a place's name.
 * Account isolation is covered by `tests/integration/people-places-sync.test.ts`; the public
 * wishlist's columns by `tests/integration/wishlist-share-routes.test.ts`.
 */

test.use({ serviceWorkers: "block" });

const PERSON = "Margaux Privée";
const PLACE = "Colmar Secret";
/** Lower-cased, accent-free pieces of the names that must never reach a catalog or a cover. */
const MARKERS = ["margaux", "colmar"];

/** A catalog hit with an ISBN, so the book has a cover (`/api/covers/book?isbn=…`). */
const PETIT_PRINCE = {
  isbn: "9782070612758",
  title: "Le Petit Prince",
  author: "Antoine de Saint-Exupéry",
  publicationYear: 1999,
  publisher: "Gallimard",
};

/** The book search answers from a fixture, so the run never depends on a live catalog. */
async function mockBookCatalog(page: Page): Promise<void> {
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route("**/api/books/search*", (route) =>
    route.fulfill(json({ results: [PETIT_PRINCE] })),
  );
  await page.route("**/api/books/lookup*", (route) => route.fulfill(json(PETIT_PRINCE)));
}

type Seen = { url: string; body: string };

function watchRequests(page: Page): Seen[] {
  const seen: Seen[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!/^https?:/.test(url)) return;
    seen.push({ url, body: request.postData() ?? "" });
  });
  return seen;
}

const plain = (text: string): string => {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    // Keep the raw text: a stray « % » is no reason to skip the check.
  }
  return decoded
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
};

test("people and places stay on the app's origin, out of catalogs and covers", async ({
  page,
  baseURL,
}) => {
  test.slow();
  const origin = new URL(baseURL!).origin;
  const seen = watchRequests(page);
  await mockBookCatalog(page);
  await signIn(page);

  // A catalog book from quick add, recommended by and lent to a person.
  await openList(page, "books");
  await openQuickAddType(page, "book");
  await quickAdd.input(page).fill("petit prince");
  const hit = quickAdd.catalogRows(page, "book").first();
  await quickAddAddButton(hit).click();
  await expect(hit).toHaveAttribute("data-state", "added");
  await closeQuickAdd(page);
  await openItem(page, "Le Petit Prince");
  await editItem(page);
  await page.getByLabel(recommendedByLabel(), { exact: true }).fill(PERSON);
  await page.getByTestId("recommended-by-create").click();
  await expect(page.getByTestId("recommended-by-token")).toBeVisible();
  await page.getByLabel(t("books.loan.to"), { exact: true }).fill("margaux");
  await page.getByRole("option", { name: PERSON, exact: true }).click();
  await saveItem(page);

  // A souvenir with the person and a place; their pages, a note, the lists, search.
  await page.goto("/souvenirs/liste");
  await page.locator("[data-testid=souvenir-add]:visible").click();
  const sheet = page.getByTestId("souvenir-sheet");
  await sheet.getByLabel(t("field.title"), { exact: true }).fill("Marché de Noël");
  await addSouvenirPerson(page, sheet, PERSON);
  await addSouvenirPlace(page, sheet, PLACE);
  await sheet.getByTestId("souvenir-submit").click();
  await expect(sheet).toHaveCount(0);

  await page.goto("/people");
  await page.getByRole("link", { name: PERSON, exact: true }).click();
  await expect(page.getByTestId("person-linked-recommended_by")).toBeVisible();
  await page.getByTestId("person-add-note").click();
  await page.getByTestId("person-note").fill("Rencontrée à Colmar");
  await page.getByTestId("person-submit").click();
  await page.goto("/places");
  await page.getByRole("link", { name: PLACE, exact: true }).click();
  await expect(page.getByTestId("place-linked-souvenir")).toBeVisible();
  await page.goto("/search");
  await page.getByPlaceholder(t("search.placeholder")).fill("margaux");
  await expect(page.getByTestId("search-result-person")).toHaveCount(1);
  await page.getByPlaceholder(t("search.placeholder")).fill("colmar");
  await expect(page.getByTestId("search-result-place")).toHaveCount(1);

  // The screens that show covers: the books list and its wishlist tab, the book itself.
  await openList(page, "books");
  await openItem(page, "Le Petit Prince");
  await expect(page.getByTestId("detail-recommended-by")).toBeVisible();

  const thirdParty = seen.filter((request) => new URL(request.url).origin !== origin);
  expect(thirdParty.map((request) => request.url)).toEqual([]);
  const outbound = seen.filter((request) =>
    /^\/api\/(books|movies|music|covers)\b/.test(new URL(request.url).pathname),
  );
  const paths = outbound.map((request) => new URL(request.url).pathname);
  expect(paths).toContain("/api/books/search");
  expect(paths).toContain("/api/covers/book");
  const leaking = outbound.filter((request) =>
    MARKERS.some((marker) => plain(request.url + request.body).includes(marker)),
  );
  expect(leaking.map((request) => request.url)).toEqual([]);
});
