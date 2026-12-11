import { expect, test, type Browser, type Page, type Route } from "@playwright/test";

import { recommenderLabel } from "../../src/components/fields/labels";
import {
  deviceShareClock,
  shareDateLabel,
  withShareDate,
} from "../../src/components/wishlist/share-labels";
import { expectNoSeriousA11yViolations } from "./a11y-helpers";
import { openItem, signIn, t } from "./list-helpers";
import { row, seedItems, swipeRow } from "./list-row-helpers";
import {
  closeShareSheet,
  createLinkViaApi,
  deviceDump,
  occurrences,
  openShareSheet,
  openWishlistTab,
  seedSyncedItems,
  shareSheet,
  sheetUrl,
  tokenOf,
  waitForPush,
} from "./wishlist-share-helpers";

/** 018 US3: share the wishlist through one private link, from the app. */

// Serwist routes /api/* through the service worker, which bypasses page.route mocks (the
// expired, invalidated and sharing-off states are mocked answers). The leak spec runs with it.
test.use({ serviceWorkers: "block" });

const count = (n: number) =>
  t(n === 1 ? "wishlist.public.count_one" : "wishlist.public.count_other").replace(
    "{count}",
    String(n),
  );

/** Private fields of the seeded books: none may reach the public page. */
const PRIVATE_MARKERS = [
  "Camille",
  "Note privée 018",
  "Annotation intime 018",
  "etiquette-secrete",
  "Dune",
];

const WISHLIST = [
  {
    type: "book" as const,
    title: "Veiller sur elle",
    author: "Jean-Baptiste Andrea",
    status: "to_read",
    notOwned: true,
    recommendedBy: "Camille",
    notes: "Note privée 018",
    tags: ["etiquette-secrete"],
    isbn: "9782378803759",
    publisher: "L'Iconoclaste",
    publicationYear: 2023,
  },
  {
    type: "book" as const,
    title: "Le Mage du Kremlin",
    author: "Giuliano da Empoli",
    status: "read",
    rating: 4,
    notOwned: true,
    notes: "Annotation intime 018",
  },
  { type: "book" as const, title: "Dune", status: "to_read", notOwned: false },
];

async function anonymousPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  return context.newPage();
}

/** The same account on a second device: same session, its own (empty) device store. */
async function secondDevice(browser: Browser, page: Page): Promise<Page> {
  const storageState = await page.context().storageState();
  const context = await browser.newContext({ storageState, serviceWorkers: "block" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  return context.newPage();
}

const readClipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function publicTitles(visitor: Page): Promise<string[]> {
  return visitor.locator("main li h2").allTextContents();
}

test("the owner shares « Pas chez moi » through one link: only the books to get, the same link everywhere, nothing kept on the device", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const email = await signIn(page);
  await seedSyncedItems(page, WISHLIST);
  await openWishlistTab(page);
  await expect(page.getByTestId("wishlist-share-line")).toHaveText(t("wishlist.share.card.none"));
  await expect(row(page, "Veiller sur elle")).toContainText(recommenderLabel("Camille"));

  // No link yet: the name, then « Créer le lien ».
  await openShareSheet(page);
  const sheet = shareSheet(page);
  const name = sheet.getByTestId("wishlist-share-name");
  await expect(name).toHaveValue(t("wishlist.share.name.default"));
  await name.fill("   ");
  await sheet.getByTestId("wishlist-share-create").click();
  await expect(sheet).toContainText(t("wishlist.share.name.invalid"));
  await name.fill("Les envies de Sam");
  await sheet.getByTestId("wishlist-share-create").click();
  const url = await sheetUrl(page);
  expect(url.startsWith(`${baseURL}/envies/`)).toBe(true);
  const token = tokenOf(url);
  await expect(page.getByTestId("wishlist-share-line")).toContainText(
    t("wishlist.share.card.active").split(" · ")[0],
  );

  // « Copier »: the toast, and the clipboard holds the link.
  await sheet.getByTestId("wishlist-share-copy").click();
  await expect(
    page.getByRole("status").filter({ hasText: t("wishlist.share.copied") }),
  ).toBeVisible();
  expect(await readClipboard(page)).toBe(url);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=wishlist-share-sheet]" });

  // Someone without an account opens it: the name, the count, the two books, nothing private.
  const visitor = await anonymousPage(browser);
  const opened = await visitor.goto(new URL(url).pathname);
  expect(opened?.status()).toBe(200);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Les envies de Sam");
  await expect(visitor.locator("main")).toContainText(count(2));
  expect(await publicTitles(visitor)).toEqual(["Le Mage du Kremlin", "Veiller sur elle"]);
  const card = visitor.locator("main li").filter({ hasText: "Veiller sur elle" });
  await expect(card).toContainText("Jean-Baptiste Andrea");
  await expect(card).toContainText("L'Iconoclaste · 2023");
  await expect(card).toContainText(t("wishlist.public.isbn").replace("{isbn}", "9782378803759"));
  const html = await visitor.content();
  for (const marker of [...PRIVATE_MARKERS, email, recommenderLabel("Camille")]) {
    expect(html, marker).not.toContain(marker);
  }
  expect(html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);

  // « Voir comme tes proches » lists the same books, in the same order.
  await sheet.getByTestId("wishlist-share-preview").click();
  const preview = page.getByTestId("wishlist-preview-sheet");
  await expect(preview).toContainText("Les envies de Sam");
  await expect(preview.getByTestId("wishlist-preview-count")).toHaveText(count(2));
  await expect(preview.getByTestId("wishlist-preview-entry").locator("p.font-semibold")).toHaveText(
    await publicTitles(visitor),
  );
  await preview.getByRole("button", { name: t("action.close") }).click();
  await expect(preview).toHaveCount(0);
  await closeShareSheet(page);

  // « Je l'ai » on the owner's device: once pushed, the page no longer lists it (SC-008).
  await openItem(page, "Le Mage du Kremlin");
  await page.getByTestId("detail-got-it").click();
  await expect(page.getByTestId("detail-not-owned")).toHaveCount(0);
  await waitForPush(page);
  await visitor.reload();
  expect(await publicTitles(visitor)).toEqual(["Veiller sur elle"]);
  await expect(visitor.locator("main")).toContainText(count(1));

  // A second signed-in device shows and copies the same link (SC-014).
  const other = await secondDevice(browser, page);
  await openWishlistTab(other);
  await openShareSheet(other);
  expect(await sheetUrl(other)).toBe(url);
  await shareSheet(other).getByTestId("wishlist-share-copy").click();
  expect(await readClipboard(other)).toBe(url);

  // « Nouveau lien » there: confirmed, a new token; the old one answers 404 like any unknown one.
  await shareSheet(other).getByTestId("wishlist-share-regenerate").click();
  const confirmRegenerate = other.getByTestId("wishlist-share-confirm-regenerate");
  await expect(confirmRegenerate).toContainText(t("wishlist.share.confirmRegenerate.body"));
  await confirmRegenerate.getByTestId("wishlist-share-confirm-regenerate-ok").click();
  await expect(confirmRegenerate).toHaveCount(0);
  await expect(shareSheet(other).getByTestId("wishlist-share-url")).not.toHaveValue(url);
  const fresh = await sheetUrl(other);
  const freshToken = tokenOf(fresh);
  expect(freshToken).not.toBe(token);
  expect((await visitor.goto(new URL(url).pathname))?.status()).toBe(404);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(
    t("wishlist.public.notFound"),
  );
  expect((await visitor.goto(new URL(fresh).pathname))?.status()).toBe(200);

  // The first device's next opening shows the new link.
  await openWishlistTab(page);
  await openShareSheet(page);
  expect(await sheetUrl(page)).toBe(fresh);

  // « Modifier le nom »: the page follows.
  await sheet.getByTestId("wishlist-share-rename").click();
  const renameSheet = page.getByTestId("wishlist-share-rename-sheet");
  await expect(renameSheet.getByTestId("wishlist-share-rename-name")).toBeFocused();
  await renameSheet.getByTestId("wishlist-share-rename-name").fill("Idées cadeaux de Sam");
  await renameSheet.getByTestId("wishlist-share-rename-save").click();
  await expect(renameSheet).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("Idées cadeaux de Sam");

  // « Arrêter le partage »: a calm confirmation, then 404 and « Créer le lien » again.
  await sheet.getByTestId("wishlist-share-revoke").click();
  const confirmRevoke = page.getByTestId("wishlist-share-confirm-revoke");
  await expect(confirmRevoke).toContainText(t("wishlist.share.confirmRevoke.body"));
  await expect(confirmRevoke.getByTestId("wishlist-share-confirm-revoke-ok")).toBeFocused();
  await expectNoSeriousA11yViolations(page, {
    include: "[data-testid=wishlist-share-confirm-revoke]",
  });
  await confirmRevoke.getByTestId("wishlist-share-confirm-revoke-ok").click();
  await expect(confirmRevoke).toHaveCount(0);
  await expect(sheet.getByTestId("wishlist-share-create")).toBeVisible();
  await expect(sheet.getByTestId("wishlist-share-name")).toBeFocused();
  await expect(sheet.getByTestId("wishlist-share-url")).toHaveCount(0);
  await expect(page.getByTestId("wishlist-share-line")).toHaveText(t("wishlist.share.card.none"));
  expect((await visitor.goto(new URL(fresh).pathname))?.status()).toBe(404);
  await closeShareSheet(page);

  // Neither owner device kept either link anywhere (SC-009).
  for (const device of [page, other]) {
    const dump = await deviceDump(device);
    expect(occurrences(dump, token), "first token").toBe(0);
    expect(occurrences(dump, freshToken), "second token").toBe(0);
    expect(dump).toContain("Veiller sur elle");
  }

  await visitor.context().close();
  await other.context().close();
});

test("offline, the link waits for the network: a link already on screen stays copyable, the preview works", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  await seedItems(page, [WISHLIST[0], WISHLIST[1]]);
  const url = await createLinkViaApi(page, "Les envies de Sam");
  await openWishlistTab(page);
  await openShareSheet(page);
  expect(await sheetUrl(page)).toBe(url);
  const sheet = shareSheet(page);

  // The network drops with the link on screen: copy stays, managing waits.
  await context.setOffline(true);
  await expect(sheet.getByTestId("wishlist-share-offline")).toHaveText(t("wishlist.share.offline"));
  await expect(sheet.getByTestId("wishlist-share-url")).toHaveValue(url);
  for (const action of ["rename", "regenerate", "revoke"]) {
    await expect(sheet.getByTestId(`wishlist-share-${action}`)).toBeDisabled();
  }
  await sheet.getByTestId("wishlist-share-copy").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);

  // Opened offline: no link shown, nothing to create, the preview still works.
  await closeShareSheet(page);
  await page.getByTestId("wishlist-share-open").click();
  await expect(sheet.getByTestId("wishlist-share-offline")).toBeVisible();
  await expect(sheet.getByTestId("wishlist-share-url")).toHaveCount(0);
  await expect(sheet.getByTestId("wishlist-share-create")).toHaveCount(0);
  await sheet.getByTestId("wishlist-share-preview").click();
  const preview = page.getByTestId("wishlist-preview-sheet");
  await expect(preview.getByTestId("wishlist-preview-entry")).toHaveCount(2);
  await expect(preview.getByTestId("wishlist-preview-pending")).toHaveCount(0);
  await preview.getByRole("button", { name: t("action.close") }).click();
  await closeShareSheet(page);

  // « Je l'ai » offline: the preview follows at once and says the link will follow at sync.
  await swipeRow(row(page, "Le Mage du Kremlin"), "right");
  await expect(row(page, "Le Mage du Kremlin")).toHaveCount(0);
  await page.getByTestId("wishlist-share-open").click();
  await sheet.getByTestId("wishlist-share-preview").click();
  await expect(preview.getByTestId("wishlist-preview-entry")).toHaveCount(1);
  await expect(preview.getByTestId("wishlist-preview-pending")).toHaveText(
    t("wishlist.preview.pending"),
  );
  await preview.getByRole("button", { name: t("action.close") }).click();

  // Back online, the open sheet reads the status and shows the link again.
  await context.setOffline(false);
  await expect(sheet.getByTestId("wishlist-share-offline")).toHaveCount(0);
  expect(await sheetUrl(page)).toBe(url);
});

/** Answers GET /api/wishlist-share with `answer` (and POST with `post` when given). */
async function mockShareStatus(
  page: Page,
  answer: { status?: number; body: unknown },
  post?: { status: number; body: unknown },
): Promise<void> {
  await page.unroute("**/api/wishlist-share");
  await page.route("**/api/wishlist-share", (route: Route) => {
    const reply = route.request().method() === "POST" && post !== undefined ? post : answer;
    return route.fulfill({
      status: reply.status ?? 200,
      contentType: "application/json",
      body: JSON.stringify(reply.body),
    });
  });
}

const mockedShare = (state: "expired" | "invalidated" | "active") => ({
  displayName: "Les envies de Sam",
  createdAt: "2026-09-01T10:00:00.000Z",
  expiresAt: "2026-12-01T10:00:00.000Z",
  state,
});

test("an expired or invalidated link, sharing switched off on the server and a server error each say so calmly", async ({
  page,
}) => {
  await signIn(page);
  await seedItems(page, [WISHLIST[0]]);
  const sheet = shareSheet(page);
  const expiredOn = shareDateLabel(mockedShare("expired").expiresAt, deviceShareClock());

  // Expired: when, and « Générer un nouveau lien » as the one primary action.
  await mockShareStatus(page, { body: { available: true, share: mockedShare("expired") } });
  await openWishlistTab(page);
  await expect(page.getByTestId("wishlist-share-line")).toHaveText(
    withShareDate(t("wishlist.share.expired"), expiredOn),
  );
  await openShareSheet(page);
  await expect(sheet.getByTestId("wishlist-share-expired")).toHaveText(
    withShareDate(t("wishlist.share.expired.body"), expiredOn),
  );
  await expect(sheet.getByTestId("wishlist-share-regenerate")).toHaveText(
    t("wishlist.share.regenerateFresh"),
  );
  await expect(sheet.getByTestId("wishlist-share-revoke")).toBeVisible();
  await expect(sheet.getByTestId("wishlist-share-url")).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=wishlist-share-sheet]" });
  await closeShareSheet(page);

  // Invalidated (the server's key changed).
  await mockShareStatus(page, { body: { available: true, share: mockedShare("invalidated") } });
  await openShareSheet(page);
  await expect(sheet.getByTestId("wishlist-share-invalidated")).toHaveText(
    t("wishlist.share.invalidated.body"),
  );
  await expect(sheet.getByTestId("wishlist-share-regenerate")).toBeVisible();
  await closeShareSheet(page);

  // Sharing off on the server: no create, copy or share — and « Arrêter » only with a link.
  await mockShareStatus(page, { body: { available: false, share: null } });
  await openShareSheet(page);
  await expect(sheet.getByTestId("wishlist-share-unavailable")).toHaveText(
    t("wishlist.share.unavailable.body"),
  );
  for (const action of ["create", "copy", "share", "revoke", "regenerate"]) {
    await expect(sheet.getByTestId(`wishlist-share-${action}`)).toHaveCount(0);
  }
  await expect(sheet.getByTestId("wishlist-share-preview")).toBeEnabled();
  await closeShareSheet(page);

  // A 503 on « Créer le lien » switches to the same state, not to an error.
  await mockShareStatus(
    page,
    { body: { available: true, share: null } },
    { status: 503, body: { error: "sharing_unavailable" } },
  );
  await openShareSheet(page);
  await mockShareStatus(
    page,
    { body: { available: false, share: null } },
    { status: 503, body: { error: "sharing_unavailable" } },
  );
  await sheet.getByTestId("wishlist-share-create").click();
  await expect(sheet.getByTestId("wishlist-share-unavailable")).toBeVisible();
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await closeShareSheet(page);

  // Any other server failure: the one alert of the sheet.
  await mockShareStatus(page, { status: 500, body: {} });
  await openShareSheet(page);
  await expect(sheet.getByRole("alert")).toHaveText(t("wishlist.share.error"));
  await closeShareSheet(page);

  // Réglages › « Liste d'envies » follows the same status.
  await mockShareStatus(page, { body: { available: false, share: mockedShare("active") } });
  await page.goto("/settings");
  const settings = page.getByTestId("settings-wishlist-share");
  await expect(settings.getByTestId("wishlist-share-line")).toHaveText(
    t("wishlist.share.unavailable"),
  );
  await settings.getByTestId("settings-wishlist-manage").click();
  await expect(sheet.getByTestId("wishlist-share-unavailable")).toBeVisible();
  await expect(sheet.getByTestId("wishlist-share-revoke")).toBeVisible();
  await expect(sheet.getByTestId("wishlist-share-create")).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, { include: "[data-testid=wishlist-share-sheet]" });
});

test("the public page reads well in both themes, 320 px wide and with text at 200 %", async ({
  page,
  browser,
}) => {
  await signIn(page);
  await seedSyncedItems(page, [
    {
      type: "book",
      title: "Anticonstitutionnellement : une histoire des mots les plus longs du français",
      author: "Jean-Baptiste Andrea",
      status: "to_read",
      notOwned: true,
      isbn: "9782378803759",
      publisher: "L'Iconoclaste",
      publicationYear: 2023,
    },
    WISHLIST[1],
  ]);
  const url = await createLinkViaApi(page, "Les envies de lecture de Sam pour son anniversaire");

  // axe injects its own script: this context lets it past the page's script-free CSP.
  const context = await browser.newContext({
    serviceWorkers: "block",
    bypassCSP: true,
    viewport: { width: 320, height: 640 },
  });
  const visitor = await context.newPage();
  await visitor.goto(new URL(url).pathname);
  await expect(visitor.locator("main li")).toHaveCount(2);
  await expectNoSeriousA11yViolations(visitor);

  const overflow = () =>
    visitor.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBeLessThanOrEqual(0);
  await visitor.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await overflow()).toBeLessThanOrEqual(0);
  await expect(visitor.getByRole("heading", { level: 1 })).toBeInViewport();
  await context.close();
});
