import { expect, type Locator, type Page } from "@playwright/test";
import { recommendedByLabel } from "../../src/components/fields/labels";
import type { BookMood, BookStatus, MovieStatus } from "../../src/domain/item";
import { formatCalendarDateFr } from "../../src/i18n/format";
import fr from "../../src/i18n/fr.json";
import { fieldBox, leaveField, openField, typeInField } from "./direct-edit-helpers";
import { parisDateKey } from "./today-helpers";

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

/** The fiche, on its page or in the desktop split panel (028). */
export const itemPage = (page: Page): Locator => page.getByTestId("item-page");

/** The title read on the fiche, whichever way it is edited. */
export const itemTitle = (page: Page): Locator =>
  itemPage(page)
    .getByTestId("detail-title")
    .or(itemPage(page).locator("[data-field=title]").getByTestId("edit-read"));

/** « form »: read, then « Modifier » and « Enregistrer »; « direct »: each field in place (028). */
export type ItemPageKind = "form" | "direct";

/** Waits for the fiche, then says how it is edited. */
export async function itemPageKind(page: Page): Promise<ItemPageKind> {
  await expect(itemPage(page)).toBeVisible({ timeout: 15_000 });
  const kind = await itemPage(page).getAttribute("data-editing");
  if (kind !== "form" && kind !== "direct") throw new Error(`Unknown data-editing: ${kind}`);
  return kind;
}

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
  await expect(itemPage(page)).toBeVisible({ timeout: 15_000 });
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

/**
 * Someone, as the recommender and the loan take them: a name typed and left for the app to
 * match or create (« léa » is Léa), a proposal picked, or « Nouvelle personne « … » ».
 */
export type PersonFieldEntry = string | { search: string; pick: string } | { create: string };

/**
 * What a spec sets or expects on a book's or a film's fiche, named after the page's `data-field`s
 * (028 tasks, « Field names »). `""` is an empty text or nobody. Add a field when a spec needs it.
 */
export type ItemFieldValues = {
  author?: string;
  recommendedBy?: PersonFieldEntry;
  notOwned?: boolean;
  status?: BookStatus | MovieStatus;
  /** The page reached. */
  page?: number;
  /** « Une autre date »: YYYY-MM-DD, on a finished work. */
  finishedOn?: string;
  notes?: string;
  /** Added to the tags already there. */
  tags?: string[];
  series?: { name: string };
  saga?: { name: string; order: number };
  mood?: BookMood;
  loan?: { to: PersonFieldEntry; since?: string };
};

/** Changes these fields of the open fiche and waits until they are saved, offline too. */
export async function setItemFields(page: Page, values: ItemFieldValues): Promise<void> {
  await itemFieldsOn[await itemPageKind(page)].set(page, values);
}

/** Checks what these fields of the open fiche hold; the page is left as it was found. */
export async function expectItemFields(page: Page, values: ItemFieldValues): Promise<void> {
  await itemFieldsOn[await itemPageKind(page)].expect(page, values);
}

type ItemFieldActions = Record<"set" | "expect", typeof setItemFields>;

const itemFieldsOn: Record<ItemPageKind, ItemFieldActions> = {
  form: { set: setFormFields, expect: expectFormFields },
  direct: { set: setDirectFields, expect: expectDirectFields },
};

/** Who a person field names, as typed: the page may spell it otherwise (« léa » is Léa). */
const namedIn = (who: PersonFieldEntry): string =>
  typeof who === "string" ? who : "pick" in who ? who.pick : who.create;

/** What is read of a field edited in place. */
const readField = (page: Page, field: string): Locator =>
  fieldBox(page, field).getByTestId("edit-read");

/** The direct branch of `setItemFields`: each field with its own gesture, saved when it is left. */
async function setDirectFields(page: Page, values: ItemFieldValues): Promise<void> {
  const { status, finishedOn, page: reached, series, saga, mood, notOwned } = values;
  // The status first: it shows or hides the page and the finish day.
  if (status !== undefined) {
    await statusTab(page, status).click();
    await expectDirectFields(page, { status });
  }
  if (finishedOn !== undefined) {
    if (status !== undefined) {
      // « Terminé quand ? » / « Vu quand ? » of a work just finished: Aujourd'hui by default.
      await expect(page.getByTestId("finish-date-today")).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByTestId("finish-date-other").click();
    await page.getByTestId("finish-date-day").fill(finishedOn);
    await page.getByTestId("finish-date-day").press("Enter");
    await expectDirectFields(page, { finishedOn });
  }
  if (reached !== undefined) {
    await typeAndLeave(page, "page", [String(reached)]);
    await expectDirectFields(page, { page: reached });
  }
  for (const field of ["author", "notes"] as const) {
    const text = values[field];
    if (text === undefined) continue;
    await typeAndLeave(page, field, [text], field === "notes" ? "ok" : "enter");
    await expectDirectFields(page, { [field]: text });
  }
  if (series !== undefined) await typeAndLeave(page, "series", [series.name]);
  if (saga !== undefined) await typeAndLeave(page, "saga", [saga.name, String(saga.order)]);
  await expectDirectFields(page, { series, saga });
  for (const field of ["recommendedBy", "loan"] as const) {
    if (values[field] === undefined) continue;
    await setDirectPerson(page, field, values);
    await expectDirectFields(page, { [field]: values[field] });
  }
  if (values.tags !== undefined) await addDirectTags(page, values.tags);
  if (mood !== undefined) {
    const choices = await openField(page, "mood");
    const option = choices.locator(`[data-value="${mood}"]`);
    // A tap on the current ambiance would remove it.
    if ((await option.getAttribute("aria-pressed")) === "true") await leaveField(page, "escape");
    else await option.click();
    await expectDirectFields(page, { mood });
  }
  if (notOwned !== undefined) {
    if ((await page.getByTestId("detail-not-owned").count()) !== Number(notOwned)) {
      if (notOwned) await (await openField(page, "notOwned")).click();
      else await page.getByTestId("detail-got-it").click();
    }
    await expectDirectFields(page, { notOwned });
  }
}

const statusTab = (page: Page, status: BookStatus | MovieStatus): Locator =>
  page.getByTestId("detail-status").getByRole("tab", { name: t(`status.${status}`), exact: true });

/** Types in the one or two inputs of a field, then leaves it; it closes once it is saved. */
async function typeAndLeave(
  page: Page,
  field: string,
  [first, second]: [first: string, second?: string],
  how: "enter" | "ok" = "enter",
): Promise<void> {
  await typeInField(page, field, first);
  const inputs = fieldBox(page, field).getByTestId("edit-input");
  if (second !== undefined) await inputs.nth(1).fill(second);
  await leaveField(page, how);
  await expect(inputs).toHaveCount(0);
}

/** Return adds a tag and waits for the next one. */
async function addDirectTags(page: Page, tags: string[]): Promise<void> {
  const input = await openField(page, "tags");
  for (const tag of tags) {
    await input.fill(tag);
    await input.press("Enter");
    await expect(
      page.getByRole("button", { name: t("edit.tag.remove").replace("{tag}", tag), exact: true }),
    ).toBeVisible();
  }
  await leaveField(page, "escape");
  await expect(input).toHaveCount(0);
  await expectDirectFields(page, { tags });
}

/** In the small sheet of « Conseillé par » or « Prêté à »: a name of the list, a new one, nobody. */
async function setDirectPerson(
  page: Page,
  field: "recommendedBy" | "loan",
  values: ItemFieldValues,
): Promise<void> {
  const who = field === "loan" ? values.loan!.to : values.recommendedBy!;
  const since = field === "loan" ? values.loan!.since : undefined;
  const sheet = await openField(page, field);
  const name = namedIn(who);
  if (name === "") {
    await sheet
      .getByTestId(field === "loan" ? "loan-sheet-return" : "person-sheet-remove")
      .click();
    await expect(sheet).toHaveCount(0);
    return;
  }
  await sheet
    .getByTestId("person-sheet-search")
    .fill(typeof who === "object" && "search" in who ? who.search : name);
  const known = sheet
    .getByTestId("person-sheet-option")
    .filter({ has: page.getByText(new RegExp(`^${name}$`, "iu")) });
  const create = sheet.getByTestId("person-sheet-create");
  if (typeof who === "string") await known.or(create).first().click();
  else await ("pick" in who ? known : create).click();
  // « Conseillé par » closes on the name; the loan stays open on its day.
  if (field === "loan") {
    const day = sheet.getByTestId("loan-sheet-since");
    await expect(day).toBeVisible();
    if (since !== undefined) {
      await day.click();
      await page.getByTestId("date-sheet-other").click();
      await page.getByTestId("date-sheet-input").fill(since);
      await page.getByTestId("date-sheet-input").press("Enter");
      await expect(page.getByTestId("date-sheet")).toHaveCount(0);
      await expect(day).toHaveText(formatCalendarDateFr(since, parisDateKey()));
    }
    await sheet.getByRole("button", { name: t("action.close"), exact: true }).click();
  }
  await expect(sheet).toHaveCount(0);
}

/** The direct branch of `expectItemFields`: what is read, nothing is opened. */
async function expectDirectFields(page: Page, values: ItemFieldValues): Promise<void> {
  const { status, finishedOn, page: reached, saga, loan, recommendedBy, mood, notOwned } = values;
  const chip = page.getByTestId("detail-status-chip");
  if (status !== undefined) {
    await expect(statusTab(page, status)).toHaveAttribute("aria-selected", "true");
  }
  if (finishedOn !== undefined) {
    await expect(page.getByTestId("finish-date-day")).toHaveValue(finishedOn);
    await expect(chip).toContainText(formatCalendarDateFr(finishedOn, parisDateKey()));
  }
  if (reached !== undefined) {
    await expect(readField(page, "page")).toHaveText(new RegExp(`^p\\. ${reached}(?!\\d)`, "u"));
    // The field is ahead of the device, the chip is not.
    await expect(chip).toHaveText(new RegExp(`p\\. ${reached}$`, "u"));
  }
  const texts: [field: string, text: string | undefined][] = [
    ["author", values.author],
    ["notes", values.notes],
    ["series", values.series?.name],
    [
      "saga",
      saga && t("detail.saga").replace("{name}", saga.name).replace("{order}", String(saga.order)),
    ],
    ["mood", mood && t(`books.mood.${mood}`)],
  ];
  for (const [field, text] of texts) {
    if (text === "") await expect(fieldBox(page, field)).toHaveCount(0);
    else if (text !== undefined) await expect(readField(page, field)).toHaveText(text);
  }
  for (const [field, who] of [
    ["recommendedBy", recommendedBy],
    ["loan", loan?.to],
  ] as const) {
    if (who === undefined) continue;
    const name = namedIn(who);
    if (name === "") await expect(fieldBox(page, field)).toHaveCount(0);
    else await expect(readField(page, field)).toContainText(name, { ignoreCase: true });
  }
  if (loan?.since !== undefined) {
    await expect(readField(page, "loan")).toContainText(
      formatCalendarDateFr(loan.since, parisDateKey()),
    );
  }
  for (const tag of values.tags ?? []) {
    await expect(readField(page, "tags").getByText(tag, { exact: true })).toBeVisible();
  }
  if (notOwned !== undefined) {
    await expect(page.getByTestId("detail-not-owned")).toHaveCount(Number(notOwned));
  }
}

/** One field of the item form, by its exact label. */
const formField = (page: Page, label: string): Locator =>
  itemPage(page).getByLabel(label, { exact: true });

const formTag = (page: Page, tag: string): Locator =>
  itemPage(page).getByRole("button", { name: `${t("books.tags")}: ${tag}`, exact: true });

/** The form's plain inputs among `values`: each label with its text. */
function formTexts(values: ItemFieldValues): [label: string, text: string][] {
  const texts: [string, string | undefined][] = [
    [t("field.author"), values.author],
    [t("books.pagesRead"), values.page?.toString()],
    [t("field.notes"), values.notes],
    [t("books.series.name"), values.series?.name],
    [t("movies.franchise.name"), values.saga?.name],
    [t("movies.franchise.order"), values.saga?.order.toString()],
    [t("books.loan.since"), values.loan?.since],
  ];
  return texts.filter((entry): entry is [string, string] => entry[1] !== undefined);
}

/** The form's people fields among `values`: label, test id and who. */
function formPeople(
  values: ItemFieldValues,
): { label: string; testId: string; who: PersonFieldEntry }[] {
  const { recommendedBy, loan } = values;
  return [
    ...(recommendedBy === undefined
      ? []
      : [{ label: recommendedByLabel(), testId: "recommended-by", who: recommendedBy }]),
    ...(loan === undefined
      ? []
      : [{ label: t("books.loan.to"), testId: "book-loaned-to", who: loan.to }]),
  ];
}

/** Opens the form when the fiche is being read; true when this call opened it. */
async function openForm(page: Page): Promise<boolean> {
  const edit = page.getByTestId("detail-edit");
  await expect(edit.or(page.getByTestId("detail-edit-bar"))).toBeVisible();
  if (!(await edit.isVisible())) return false;
  await editItem(page);
  return true;
}

/** The form branch of `setItemFields`: « Modifier » unless already open, fill, « Enregistrer ». */
async function setFormFields(page: Page, values: ItemFieldValues): Promise<void> {
  await openForm(page);
  // The status first: it shows or hides the page and the finish day.
  if (values.status !== undefined) {
    await formField(page, t("field.status")).selectOption({ label: t(`status.${values.status}`) });
  }
  if (values.finishedOn !== undefined) {
    if (values.status !== undefined) {
      // « Terminé quand ? » / « Vu quand ? » of a work just finished: Aujourd'hui by default.
      await expect(page.getByTestId("finish-date-today")).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByTestId("finish-date-other").click();
    await page.getByTestId("finish-date-day").fill(values.finishedOn);
  }
  for (const [label, text] of formTexts(values)) await formField(page, label).fill(text);
  for (const { label, testId, who } of formPeople(values)) {
    await fillFormPerson(page, formField(page, label), testId, who);
  }
  for (const tag of values.tags ?? []) {
    await formField(page, t("books.tags.add")).fill(tag);
    await page.getByRole("button", { name: t("books.tags.add") }).click();
    await expect(formTag(page, tag)).toBeVisible();
  }
  if (values.mood !== undefined) {
    await formField(page, t("books.discovery.mood")).selectOption({
      label: t(`books.mood.${values.mood}`),
    });
  }
  if (values.notOwned !== undefined) {
    const toggle = page.getByTestId("edit-not-owned");
    if ((await toggle.getAttribute("aria-checked")) !== String(values.notOwned)) {
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute("aria-checked", String(values.notOwned));
  }
  await saveItem(page);
}

/** Types in a person field, then picks the proposal or « Nouvelle personne « … » » if asked. */
async function fillFormPerson(
  page: Page,
  field: Locator,
  testId: string,
  who: PersonFieldEntry,
): Promise<void> {
  if (typeof who === "string") {
    await field.fill(who);
    return;
  }
  const name = "pick" in who ? who.pick : who.create;
  await field.fill("pick" in who ? who.search : who.create);
  if ("pick" in who) await page.getByRole("option", { name, exact: true }).click();
  else await page.getByTestId(`${testId}-create`).click();
  await expect(field).toHaveValue(name);
  await expect(page.getByTestId(`${testId}-token`)).toBeVisible();
}

/** The form branch of `expectItemFields`; a form it opened closes again with « Annuler ». */
async function expectFormFields(page: Page, values: ItemFieldValues): Promise<void> {
  const openedHere = await openForm(page);
  const expected = formTexts(values);
  if (values.status !== undefined) expected.push([t("field.status"), values.status]);
  if (values.mood !== undefined) expected.push([t("books.discovery.mood"), values.mood]);
  for (const { label, who } of formPeople(values)) {
    expected.push([label, typeof who === "string" ? who : "pick" in who ? who.pick : who.create]);
  }
  for (const [label, value] of expected) {
    await expect(formField(page, label)).toBeVisible();
    await expect(formField(page, label)).toHaveValue(value);
  }
  if (values.finishedOn !== undefined) {
    await expect(page.getByTestId("finish-date-day")).toHaveValue(values.finishedOn);
  }
  for (const tag of values.tags ?? []) await expect(formTag(page, tag)).toBeVisible();
  if (values.notOwned !== undefined) {
    await expect(page.getByTestId("edit-not-owned")).toHaveAttribute(
      "aria-checked",
      String(values.notOwned),
    );
  }
  if (!openedHere) return;
  await page
    .getByTestId("detail-edit-bar")
    .getByRole("button", { name: t("action.cancel"), exact: true })
    .click();
  await expect(page).not.toHaveURL(/[?&]edit=1/);
  await expect(page.getByTestId("detail-edit")).toBeVisible();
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
 * « Compléter » on an added quick-add row: the sheet closes on the fiche, with its form open
 * where the page still has one.
 */
export async function completeQuickAdd(page: Page, row: Locator): Promise<void> {
  await quickAdd.complete(row).click();
  await expect(page).toHaveURL(/\/items\/[^/?]+/);
  await expect(quickAdd.sheet(page)).toHaveCount(0);
  if ((await itemPageKind(page)) === "direct") {
    await expect(page).not.toHaveURL(/[?&]edit=/);
    return;
  }
  await expect(page).toHaveURL(/\/items\/[^/?]+\?edit=1/);
  await expect(page.getByTestId("detail-edit-bar")).toBeVisible();
}

/**
 * Adds an item by title, then follows « Compléter » to its fiche, ready to fill the fields
 * quick-add no longer asks for.
 */
export async function addItemAndComplete(page: Page, kind: ItemKind, title: string): Promise<void> {
  await openQuickAddType(page, kind);
  await fillQuickAdd(page, title);
  await completeQuickAdd(page, await tapQuickAddManualRow(page));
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
