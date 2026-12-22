import { expect, type Locator, type Page } from "@playwright/test";
import fr from "../../src/i18n/fr.json";

export const t = (key: keyof typeof fr): string => fr[key];

/** Accessible name of one star radio (« 4 étoiles sur 5 »). */
export const ratingStarName = (stars: number): string =>
  t(stars < 2 ? "rating.stars_one" : "rating.stars_other").replace("{count}", String(stars));

export const mailpitUrl = process.env.MAILPIT_URL ?? "http://localhost:8025";

export type ListRoute = "shopping" | "books" | "movies" | "recipes";
export type ItemKind = "shopping" | "book" | "movie" | "recipe";

export const listPath = (type: ListRoute): string => `/lists/${type}`;

export const listTitle = (type: ListRoute): string => {
  const map: Record<ListRoute, keyof typeof fr> = {
    shopping: "list.shopping",
    books: "list.books",
    movies: "list.movies",
    recipes: "list.recipes",
  };
  return t(map[type]);
};

export const quickAddTypeLabel = (kind: ItemKind): string => {
  const map: Record<ItemKind, keyof typeof fr> = {
    shopping: "type.shopping",
    book: "type.book",
    movie: "type.movie",
    recipe: "type.recipe",
  };
  return t(map[kind]);
};

export const titleFieldLabel = (kind: ItemKind): string =>
  kind === "shopping" ? t("field.name") : t("field.title");

/** i18n-backed accessible names the browse/update UI must expose. */
export const selectors = {
  quickAdd: t("nav.quickAdd"),
  statusAll: t("status.all"),
  statusToRead: t("status.to_read"),
  statusReading: t("status.reading"),
  statusRead: t("status.read"),
  statusToWatch: t("status.to_watch"),
  statusWatched: t("status.watched"),
  fieldStatus: t("field.status"),
  fieldRating: t("field.rating"),
  fieldIngredients: t("field.ingredients"),
  fieldSteps: t("field.steps"),
  fieldNotes: t("field.notes"),
  actionAdd: t("action.add"),
  actionSave: t("action.save"),
  actionDelete: t("action.delete"),
  actionUndo: t("action.undo"),
  itemDeleted: t("item.deleted"),
  addIngredient: t("action.addIngredient"),
  addStep: t("action.addStep"),
};

export const locators = {
  quickAddButton: (page: Page) =>
    page.locator("[data-testid=nav-quick-add]:visible, [data-testid=sidebar-quick-add]:visible"),
  statusFilter: (page: Page, label: string) => page.getByRole("button", { name: label }),
  shoppingCheck: (page: Page, itemName: string) => page.getByRole("checkbox", { name: itemName }),
  itemLink: (page: Page, title: string) => page.getByRole("link", { name: title }),
  listRow: (page: Page, title: string) => page.getByRole("listitem").filter({ hasText: title }),
  rowStatus: (row: Locator) => row.getByLabel(selectors.fieldStatus),
  /** « Ta note »: the interactive Stars radio group (016 R15). */
  ratingGroup: (page: Page) => page.getByRole("radiogroup", { name: selectors.fieldRating }),
  ratingStar: (page: Page, stars: 1 | 2 | 3 | 4 | 5) =>
    locators.ratingGroup(page).getByRole("radio", { name: ratingStarName(stars), exact: true }),
  // « Annuler » is also the button of the selection bar and of the forms: look in the toast.
  undoButton: (page: Page) =>
    page.getByTestId("undo-toast").getByRole("button", { name: selectors.actionUndo }),
  /** « + » of the selected chip's title-only row (« Livre « … » sans fiche », courses…). */
  quickAddSubmit: (page: Page) => quickAddAddButton(quickAdd.manualRows(page).first()),
};

/** Quick-add chip per item kind (016 US3). */
export const quickAddChip: Record<ItemKind, string> = {
  shopping: "shopping",
  book: "book",
  movie: "movie",
  recipe: "recipe",
};

/** Accessible-name prefix of every « + » in quick-add (« Ajouter : {title} »). */
const quickAddAddPrefix = t("quickAdd.add").split("{title}")[0]!;

export const quickAddAddButton = (row: Locator): Locator =>
  row.getByRole("button", { name: quickAddAddPrefix });

/** Locators for the unified quick-add sheet (ui-routes « Quick-add sheet »). */
export const quickAdd = {
  sheet: (page: Page) => page.getByTestId("quick-add-sheet"),
  input: (page: Page) => page.getByTestId("quick-add-input"),
  chip: (page: Page, chip: string) => page.getByTestId(`quick-add-chip-${chip}`),
  rows: (page: Page) => quickAdd.sheet(page).getByTestId("quick-add-result"),
  manualRows: (page: Page) =>
    quickAdd.sheet(page).locator("[data-testid=quick-add-result][data-manual]"),
  manualRow: (page: Page, kind: string) =>
    quickAdd.sheet(page).locator(`[data-testid=quick-add-result][data-manual="${kind}"]`),
  catalogRows: (page: Page, kind: string) =>
    quickAdd.sheet(page).locator(`[data-testid=quick-add-result][data-catalog="${kind}"]`),
  catalogStatus: (page: Page) => quickAdd.sheet(page).getByTestId("quick-add-catalog-status"),
  shoppingAdded: (page: Page) => quickAdd.sheet(page).getByTestId("quick-add-shopping-added"),
  /** 021 « Idée » chip: the « Noter l'idée » row and the « n idée(s) notée(s) » footer. */
  ideaSave: (page: Page) => quickAdd.sheet(page).getByTestId("quick-add-idea-save"),
  ideaSaved: (page: Page) => quickAdd.sheet(page).getByTestId("quick-add-idea-saved"),
  complete: (row: Locator) => row.getByTestId("quick-add-complete"),
  status: (row: Locator, status: string) => row.getByTestId(`quick-add-status-${status}`),
};

/**
 * Opens an item's full detail page (read view) from a list/search row; `edit` then
 * switches to the form. On desktop a plain click on a list row opens the side panel
 * instead, so follow the link's href.
 */
export async function openItem(
  page: Page,
  title: string,
  options: { edit?: boolean } = {},
): Promise<void> {
  const link = locators.itemLink(page, title).first();
  await expect(link).toBeVisible({ timeout: 15_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error(`Row link for "${title}" has no href`);
  await page.goto(href);
  await expect(page).toHaveURL(/\/items\//);
  await expect(page.getByTestId("detail-edit")).toBeVisible({ timeout: 15_000 });
  if (options.edit) await editItem(page);
}

/** Read view → « Modifier »: the full form at `?edit=1` (016 FR-034). */
export async function editItem(page: Page): Promise<void> {
  await page.getByTestId("detail-edit").click();
  await expect(page).toHaveURL(/[?&]edit=1/);
  await expect(page.getByTestId("detail-edit-bar")).toBeVisible();
}

/** « Enregistrer » in edit mode: back to the read view once the write is confirmed. */
export async function saveItem(page: Page): Promise<void> {
  await page
    .getByTestId("detail-edit-bar")
    .getByRole("button", { name: selectors.actionSave, exact: true })
    .click();
  await expect(page.getByTestId("item-save-status")).toHaveText(t("item.saved"));
  await expect(page).not.toHaveURL(/[?&]edit=1/);
}

/** Mailpit search for one exact recipient (its `to:` filter alone also matches substrings). */
const mailpitSearch = (email: string): string =>
  `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`;

/**
 * Deletes only this recipient's mail. Never wipe the whole inbox: parallel runs (other
 * agents, other workers) share one Mailpit and would lose their magic links.
 */
export async function clearMailFor(email: string): Promise<void> {
  await fetch(mailpitSearch(email), { method: "DELETE" }).catch(() => undefined);
}

/** Tolerance between this machine's clock and Mailpit's (container) clock. */
const MAILPIT_CLOCK_SKEW_MS = 2_000;

/** Newest magic link sent to exactly `email` at or after `since` (epoch ms). */
export async function readMagicLink(email: string, since = 0, timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = await fetch(mailpitSearch(email));
    const { messages } = (await search.json()) as {
      messages: { ID: string; Created: string; To: { Address: string }[] }[];
    };
    const mine = messages.find(
      (message) =>
        message.To.some((to) => to.Address.toLowerCase() === email.toLowerCase()) &&
        Date.parse(message.Created) >= since - MAILPIT_CLOCK_SKEW_MS,
    );
    if (mine) {
      const res = await fetch(`${mailpitUrl}/api/v1/message/${mine.ID}`);
      const { Text } = (await res.json()) as { Text: string };
      const match = Text.match(/https?:\/\/\S+\/auth\/verify\?token=[^\s>"')]+/);
      if (match) return match[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No magic link received for ${email}`);
}

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${process.pid}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

/** Asks for a magic link on /sign-in and returns it (read from this recipient's mail only). */
export async function requestMagicLink(page: Page, email: string): Promise<string> {
  await clearMailFor(email);
  await page.goto("/sign-in");
  await page.getByLabel(t("signIn.email")).fill(email);
  const since = Date.now();
  await page.getByRole("button", { name: t("signIn.sendLink") }).click();
  await expect(page.getByText(t("signIn.linkSent"))).toBeVisible();
  try {
    return await readMagicLink(email, since, 8_000);
  } catch {
    // A run on an older branch may still wipe the whole inbox: ask for one more link
    // (2 links per email at most, under the 3-per-15-minutes limit). The route is same-origin only.
    const again = Date.now();
    await page.request.post("/api/auth/magic-link", {
      data: { email },
      headers: { origin: new URL(page.url()).origin },
    });
    return readMagicLink(email, again);
  }
}

/**
 * Opens a magic link and presses « Continuer » on /auth/verify: opening the link alone no
 * longer signs in (mail scanners), only the page's same-origin POST does.
 */
export async function openMagicLink(page: Page, link: string): Promise<void> {
  await page.goto(link);
  // Wait for the landing page's load event, as page.goto(link) used to: specs go offline
  // right after signing in, and a half-loaded app would miss its chunks.
  await Promise.all([
    page.waitForURL((url) => url.pathname !== "/auth/verify", { waitUntil: "load" }),
    page.getByRole("button", { name: t("verify.confirm") }).click(),
  ]);
}

/** Signs in a brand-new account through its magic link; returns the account's email. */
export async function signIn(page: Page): Promise<string> {
  const email = uniqueEmail();
  const link = await requestMagicLink(page, email);
  await openMagicLink(page, link);
  await expect(page).toHaveURL("/");
  return email;
}

/** The typed list that shows items of `kind`. */
export const listRouteOf: Record<ItemKind, ListRoute> = {
  shopping: "shopping",
  book: "books",
  movie: "movies",
  recipe: "recipes",
};

/**
 * Opens quick-add (+ slot or sidebar « Ajouter ») and selects the chip for `kind`. A typed list
 * shows only its own items, so a different kind is added from its own list to keep the new
 * item visible after the sheet closes (Aujourd'hui no longer lists items, 016 US7).
 */
export async function openQuickAddType(page: Page, kind: ItemKind): Promise<void> {
  const presetByPath: Record<string, ItemKind> = {
    "/lists/shopping": "shopping",
    "/lists/books": "book",
    "/lists/movies": "movie",
    "/lists/recipes": "recipe",
  };
  const preset = presetByPath[new URL(page.url()).pathname];
  if (preset !== undefined && preset !== kind) {
    await page.goto(listPath(listRouteOf[kind]));
  }
  await locators.quickAddButton(page).click();
  await expect(quickAdd.sheet(page)).toBeVisible();
  const chip = quickAdd.chip(page, quickAddChip[kind]);
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
}

/** Alias for capture-style e2e helpers. */
export const openQuickAdd = openQuickAddType;

export async function fillQuickAdd(page: Page, title: string): Promise<void> {
  await quickAdd.input(page).fill(title);
}

/** Closes the quick-add sheet with its « Fermer » button. */
export async function closeQuickAdd(page: Page): Promise<void> {
  await quickAdd
    .sheet(page)
    .getByRole("button", { name: t("action.close"), exact: true })
    .click();
  await expect(quickAdd.sheet(page)).toHaveCount(0);
}

/**
 * Taps the selected chip's title-only row and waits for the local write (`data-state="added"`,
 * or the « Ajoutés : … » line for courses, whose field clears after each add). Returns the row.
 */
export async function tapQuickAddManualRow(page: Page): Promise<Locator> {
  const title = await quickAdd.input(page).inputValue();
  const row = quickAdd.manualRows(page).first();
  const kind = await row.getAttribute("data-manual");
  await quickAddAddButton(row).click();
  if (kind === "shopping") {
    await expect(quickAdd.shoppingAdded(page)).toContainText(title.trim());
    await expect(quickAdd.input(page)).toHaveValue("");
  } else {
    await expect(row).toHaveAttribute("data-state", "added");
  }
  return row;
}

/** Adds the typed title with the chip's title-only row, then closes the sheet. */
export async function submitQuickAdd(page: Page): Promise<void> {
  await tapQuickAddManualRow(page);
  await closeQuickAdd(page);
}

export async function addItem(page: Page, kind: ItemKind, title: string): Promise<void> {
  // Aujourd'hui shows no item list (016 US7): add from the kind's list so the new row shows.
  if (new URL(page.url()).pathname === "/") await page.goto(listPath(listRouteOf[kind]));
  await openQuickAddType(page, kind);
  await fillQuickAdd(page, title);
  await submitQuickAdd(page);
  await expect(page.getByText(title).first()).toBeVisible();
}

/** The local (IndexedDB) record of the first active item with this title, or null. */
export async function readLocalItem(
  page: Page,
  title: string,
): Promise<Record<string, unknown> | null> {
  return page.evaluate(async (wanted) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction("items").objectStore("items").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
    });
    db.close();
    return rows.find((row) => row.title === wanted && row.deletedAt === null) ?? null;
  }, title);
}

/**
 * Adds an item by title, then follows « Compléter » to its full form (edit mode) to fill
 * the fields quick-add no longer asks for.
 */
export async function addItemAndComplete(page: Page, kind: ItemKind, title: string): Promise<void> {
  await openQuickAddType(page, kind);
  await fillQuickAdd(page, title);
  const row = await tapQuickAddManualRow(page);
  await quickAdd.complete(row).click();
  await expect(page).toHaveURL(/\/items\/[^/?]+\?edit=1/);
  await expect(quickAdd.sheet(page)).toHaveCount(0);
  await expect(page.getByTestId("detail-edit-bar")).toBeVisible();
}

export async function openList(page: Page, type: ListRoute): Promise<void> {
  await page.goto(listPath(type));
  await expect(page.getByRole("heading", { name: listTitle(type) })).toBeVisible();
}

/**
 * Notes an idea through quick add (021 US1): + slot, the « Idée » chip, the text, then
 * « Noter l'idée ». The sheet closes once the footer counts it.
 */
export async function addIdea(page: Page, text: string): Promise<void> {
  await locators.quickAddButton(page).click();
  await expect(quickAdd.sheet(page)).toBeVisible();
  const chip = quickAdd.chip(page, "idea");
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await quickAdd.input(page).fill(text);
  await quickAdd.ideaSave(page).click();
  await expect(quickAdd.ideaSaved(page)).toBeVisible();
  await expect(quickAdd.input(page)).toHaveValue("");
  await closeQuickAdd(page);
}
