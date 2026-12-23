import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";

import type { Achievement } from "../../src/domain/achievement";
import type { CodeProgress } from "../../src/domain/code-progress";
import type { CodeProject } from "../../src/domain/code-project";
import { ideaTitleFromText } from "../../src/domain/ideas/idea-text";
import type { BookQuote } from "../../src/domain/book-quote";
import { newCookbook, type Cookbook } from "../../src/domain/cookbook";
import type { FitnessSessionTemplate } from "../../src/domain/fitness/session-template";
import type { FitnessWorkoutLog, LoggedExercise } from "../../src/domain/fitness/workout-log";
import { periodForPreset, type Goal } from "../../src/domain/goal";
import type { DjSet } from "../../src/domain/dj-set";
import type { Item, NewItemInput } from "../../src/domain/item";
import type { LearningPiece } from "../../src/domain/learning-piece";
import type { MovieQuote } from "../../src/domain/movie-quote";
import {
  compositionTrackingDefaults,
  type MusicComposition,
} from "../../src/domain/music-composition";
import type { Person } from "../../src/domain/person";
import type { Place } from "../../src/domain/place";
import type { Plant } from "../../src/domain/plant";
import { shoppingQuantityPatch } from "../../src/domain/shopping/item-quantity";
import type { PracticeExercise } from "../../src/domain/practice-exercise";
import type { PracticeInstrument } from "../../src/domain/practice-instrument";
import type { ReadingGoal } from "../../src/domain/reading-goal";
import type { Souvenir } from "../../src/domain/souvenir";
import type { VegetableCulture } from "../../src/domain/vegetable-culture";
import { buildAchievement } from "../unit/memories-growth/fixtures";
import { codeProgressIdFor, localDay } from "./code-projects-helpers";
import { buildDjSet, buildLearningPiece } from "../unit/music-practice/fixtures";
import { buildBookQuote, buildItem, buildSouvenir, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 028 « Tout se modifie dans la fiche »: open, fill and leave a field with the gesture of its
 * pattern, read what a page offers to edit, lose the app, and seed a souvenir or a book with every
 * setting or none. The attributes are those of specs/028-edition-directe/tasks.md, « Test ids and
 * attributes ».
 */

/** One kind of field, one gesture (FR-006): `data-pattern` on the field. */
export type FieldPattern =
  | "line"
  | "text"
  | "choice"
  | "number"
  | "toggle"
  | "date"
  | "people"
  | "person"
  | "link"
  | "lines"
  /** Rows of a page, each opening its own sheet (a séance's exercises). */
  | "rows"
  | "tags"
  | "pair";

/** Patterns whose words are typed in place. */
const TYPED = new Set(["line", "text", "number", "link", "lines", "tags", "pair"]);
/** Patterns whose choice is made in a small sheet. */
const IN_A_SHEET = new Set(["date", "people", "person", "rows"]);
/** Patterns whose value is itself a link: « Changer » edits it, « + Relier » a list of « Liés ». */
const BEHIND_CHANGE = new Set(["people", "link"]);
const CHANGES = "[data-testid=edit-change], [data-testid=souvenir-link-picker]";
/** Yes / no fields: a tap changes them, so there is nothing to open. */
const TOGGLES = new Set(["favourite", "notOwned"]);

/** Every shown element of this field (a wide screen may also hold a hidden panel). */
export const fieldBox = (page: Page, field: string): Locator =>
  page.locator(`[data-field="${field}"][data-pattern]`).filter({ visible: true });

const addButton = (page: Page, field: string): Locator =>
  page.locator(`[data-testid="edit-add"][data-add="${field}"]`).filter({ visible: true });

/**
 * Two taps closer than 300 ms, on the same spot of the screen, are a double tap: it selects a word.
 * With a margin: a loaded machine sends the first one late (seen at 373 ms).
 */
const DOUBLE_TAP_MS = 500;
const lastTap = new WeakMap<Page, number>();

/**
 * A finger on a phone, the mouse on a computer. Playwright can scroll the next field to where the
 * last one was and tap it 200 ms later, which no finger does: it waits, or a word is selected and
 * the field stays closed, as it should.
 */
async function press(page: Page, target: Locator): Promise<void> {
  if (!(await page.evaluate(() => navigator.maxTouchPoints > 0))) return target.click();
  const wait = DOUBLE_TAP_MS - (Date.now() - (lastTap.get(page) ?? 0));
  if (wait > 0) await page.waitForTimeout(wait);
  await target.tap();
  lastTap.set(page, Date.now());
}

/** What a gesture opened: the sheet, the text field, or the box holding the choices. */
async function opened(page: Page, box: Locator): Promise<Locator> {
  const sheet = page.getByRole("dialog");
  const open = box.and(page.locator("[data-open]"));
  // A text inside a sheet (a composition's session): it opens with the tap, in the sheet itself.
  const inSheet = sheet.last().locator("[data-open]").and(box).getByTestId("edit-input");
  if ((await inSheet.count()) > 0) {
    await expect(inSheet).toBeFocused();
    return inSheet;
  }
  await expect(sheet.or(open).first()).toBeVisible();
  if ((await sheet.count()) > 0) return sheet.last();
  const pattern = (await open.first().getAttribute("data-pattern")) ?? "";
  if (IN_A_SHEET.has(pattern)) {
    await expect(sheet.last()).toBeVisible();
    return sheet.last();
  }
  if (!TYPED.has(pattern)) return open.first();
  const inputs = open.getByTestId("edit-input");
  // A line opens where it was touched: on its quantity or on its name.
  const input = pattern === "lines" ? inputs.and(page.locator(":focus")) : inputs.first();
  await expect(input).toBeFocused();
  return input;
}

/**
 * Opens a field with the gesture of its pattern: a tap on what is read, « Changer », or its « + »
 * (unfolding « Autres… » when it is there). Returns the text field, else the sheet, else the box
 * that holds the choices. A control always on screen (status, stars) and a yes / no are returned
 * untouched, because touching them changes the value.
 */
export async function openField(page: Page, field: string): Promise<Locator> {
  const box = fieldBox(page, field);
  const add = addButton(page, field);
  const more = page.getByTestId("edit-add-more").filter({ visible: true });
  await expect(box.or(add).or(more).first(), `« ${field} » is on the page`).toBeVisible();

  if ((await box.count()) === 0) {
    if ((await add.count()) === 0) await press(page, more);
    await expect(add, `« ${field} » has a « + »`).toBeVisible();
    if (TOGGLES.has(field)) return add;
    await press(page, add);
    return opened(page, box);
  }

  const pattern = (await box.first().getAttribute("data-pattern")) ?? "";
  if (pattern === "toggle") return box.first();
  if ((await box.and(page.locator("[data-open]")).count()) > 0) return opened(page, box);
  const target = BEHIND_CHANGE.has(pattern) ? box.locator(CHANGES) : box.getByTestId("edit-read");
  if (pattern === "rows") {
    await press(page, box.getByRole("button").first());
    return opened(page, box);
  }
  if (pattern === "choice" && (await target.count()) === 0) return box.first();
  // « Quantité » of a shopping line is always a field between − and + (025).
  if (pattern === "number" && (await target.count()) === 0) return box.locator("input");
  await press(page, target.first());
  return opened(page, box);
}

/** Opens a text field (or keeps it open) and puts `text` in place of its words. Doesn't leave it. */
export async function typeInField(page: Page, field: string, text: string): Promise<void> {
  const input = await openField(page, field);
  const testId = await input.getAttribute("data-testid");
  if (testId !== "edit-input") {
    throw new Error(`« ${field} » opens ${testId ?? "choices"}, not a text: use openField()`);
  }
  await input.fill(text);
}

/**
 * A point of the page that holds nothing to touch: no field, control, sheet or toast, nor one so
 * close that the browser gives it the finger's tap.
 */
async function emptyGround(page: Page): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(() => {
    const touchable =
      "a, button, input, textarea, select, label, summary, dialog, nav, [role], [data-field], [data-keeps-typing]";
    const isFree = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest(touchable) === null;
    const FINGER = 14;
    const around = [-FINGER, 0, FINGER];
    for (let y = FINGER; y < window.innerHeight - FINGER; y += 12) {
      for (let x = FINGER; x < window.innerWidth - FINGER; x += 24) {
        if (around.every((dx) => around.every((dy) => isFree(x + dx, y + dy)))) return { x, y };
      }
    }
    return null;
  });
  if (point === null) throw new Error("no empty ground on this screen");
  return point;
}

/**
 * Leaves the open field: Return, « OK », Échap, a tap on empty ground, or Tab. It doesn't wait for
 * the field to close: a text too long stays open, and the test says what it expects.
 */
export async function leaveField(
  page: Page,
  how: "enter" | "ok" | "escape" | "tap" | "tab",
): Promise<void> {
  if (how === "ok") return press(page, page.locator("[data-open]").getByTestId("edit-ok"));
  if (how === "tap") {
    const { x, y } = await emptyGround(page);
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    return;
  }
  await page.keyboard.press({ enter: "Enter", escape: "Escape", tab: "Tab" }[how]);
}

/**
 * The fields shown and the « + » offered, in the order of the page. A field editable in two places
 * is listed twice (SC-003). « + » folded behind « Autres… » are not listed until it is opened.
 */
export function fieldNames(page: Page): Promise<{ fields: string[]; adds: string[] }> {
  return page.evaluate(() => {
    const shown = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.checkVisibility());
    const fields = shown("[data-field][data-pattern]")
      .map((el) => ({ el, name: el.dataset.field! }))
      // A box inside the box of the same field is one place, not two.
      .filter(
        ({ el, name }) =>
          !el.parentElement?.closest(`[data-field="${CSS.escape(name)}"][data-pattern]`),
      );
    return {
      fields: fields.map(({ name }) => name),
      adds: shown("[data-testid=edit-add][data-add]").map((el) => el.dataset.add!),
    };
  });
}

/** What a store of this device holds: `keys` alone, or its rows. */
export function readStore(page: Page, store: string, what: "keys" | "rows"): Promise<unknown[]> {
  return page.evaluate(
    async ({ name, keys }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("muni");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      try {
        return await new Promise<unknown[]>((resolve, reject) => {
          const source = db.transaction(name).objectStore(name);
          const request = (keys ? source.getAllKeys() : source.getAll()) as IDBRequest<unknown[]>;
          request.onerror = () => reject(request.error);
          request.onsuccess = () => resolve(request.result);
        });
      } finally {
        db.close();
      }
    },
    { name: store, keys: what === "keys" },
  );
}

/**
 * Ids waiting to be sent in an outbox (`souvenirOutbox`, `outbox` for items, `personOutbox`…).
 * Offline, it is the list of what was written; online, the sync empties it.
 */
export async function outboxIds(page: Page, outbox: string): Promise<string[]> {
  return (await readStore(page, outbox, "keys")) as string[];
}

/** One row as this device stores it (`souvenirs`, `items`…), deleted or not. */
export async function storedRow<T extends { id: string }>(
  page: Page,
  store: string,
  id: string,
): Promise<T | undefined> {
  return ((await readStore(page, store, "rows")) as T[]).find((row) => row.id === id);
}

function setVisibility(page: Page, state: DocumentVisibilityState): Promise<void> {
  return page.evaluate((next) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => next });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => next === "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

/**
 * Another app, or the screen locked: the page hears it is hidden and stays so until `comeBack`.
 * Headless pages never hide by themselves, so the state is set by hand. No `pagehide`, no blur.
 */
export const sendToBackground = (page: Page): Promise<void> => setVisibility(page, "hidden");

/** The owner comes back to the app left with `sendToBackground`. */
export const comeBack = (page: Page): Promise<void> => setVisibility(page, "visible");

/**
 * The system kills the app: its process dies, so the page runs nothing (no `pagehide`, no
 * `visibilitychange`, no unmount). Reopens the same address in a new page of the same device,
 * with an empty session storage. The old page is closed: go on with the one returned.
 */
export async function killAndReopen(page: Page): Promise<Page> {
  const context = page.context();
  const url = page.url();
  const session = await context.newCDPSession(page);
  const dead = page.waitForEvent("crash");
  // The command never answers: the process it was sent to is gone.
  void session.send("Page.crash").catch(() => undefined);
  await dead;
  await page.close();
  const next = await context.newPage();
  await next.goto(url);
  return next;
}

/** A person or a place, as this device stores it. */
const named = (name: string): Person & Place => ({
  id: randomUUID(),
  name,
  note: null,
  mergedIntoId: null,
  createdAt: new Date().toISOString(),
  deletedAt: null,
  fieldsUpdatedAt: {},
});

/** Someone the owner already knows. */
export async function seedPerson(
  page: Page,
  name: string,
  more: Partial<Person> = {},
): Promise<Person> {
  const person = { ...named(name), ...more };
  await seedLocal(page, { persons: [person] });
  return person;
}

/** Somewhere the owner already knows. */
export async function seedPlace(
  page: Page,
  name: string,
  more: Partial<Place> = {},
): Promise<Place> {
  const place = { ...named(name), ...more };
  await seedLocal(page, { places: [place] });
  return place;
}

/**
 * A souvenir with every field of FR-040, dated today. Written on this device only: open
 * `/souvenirs/{id}` with a page load to see it.
 */
export async function seedFullSouvenir(
  page: Page,
  more: Partial<Souvenir> = {},
): Promise<{ souvenir: Souvenir; person: Person; place: Place }> {
  const person = named("Léa");
  const place = named("Biarritz");
  const souvenir: Souvenir = {
    ...buildSouvenir("Dîner chez Léa", parisDateKey()),
    body: "On a ri toute la soirée.\nEt la tarte aux figues.",
    mood: "joyeux",
    favourite: true,
    links: [
      { kind: "person", id: person.id },
      { kind: "place", id: place.id },
    ],
    ...more,
  };
  await seedLocal(page, { persons: [person], places: [place], souvenirs: [souvenir] });
  return { souvenir, person, place };
}

/** A souvenir with a title and today's date, nothing else. */
export async function seedBareSouvenir(page: Page, title = "Balade au lac"): Promise<Souvenir> {
  const souvenir = buildSouvenir(title, parisDateKey());
  await seedLocal(page, { souvenirs: [souvenir] });
  return souvenir;
}

/** A réalisation the owner wrote, with a title and today's date, nothing else. */
export async function seedBareAchievement(
  page: Page,
  more: Partial<Achievement> = {},
): Promise<Achievement> {
  const achievement = buildAchievement({
    id: randomUUID(),
    origin: "manual",
    ruleId: null,
    ruleVersion: null,
    threshold: null,
    title: "Premier semi-marathon",
    earnedOn: parisDateKey(),
    links: [],
    createdAt: new Date().toISOString(),
    fieldsUpdatedAt: {},
    ...more,
  });
  await seedLocal(page, { achievements: [achievement] });
  return achievement;
}

/** A réalisation the owner wrote, with every field of FR-040, linked to a book. */
export async function seedFullAchievement(
  page: Page,
  more: Partial<Achievement> = {},
): Promise<{ achievement: Achievement; book: Item }> {
  const book = buildItem({ type: "book", title: "Courir de plaisir" });
  await seedLocal(page, { items: [book] });
  const achievement = await seedBareAchievement(page, {
    body: "21 km sous la pluie.\nEt le sourire à l'arrivée.",
    links: [{ kind: "item", id: book.id }],
    ...more,
  });
  return { achievement, book };
}

type WorkFields = Partial<Omit<NewItemInput, "id" | "type">>;

/**
 * A finished book with every setting of FR-040, a citation, another edition, and what a catalog
 * gives. For the page number, pass a reading one: `{ status: "reading", finishedOn: null,
 * pagesRead: 212 }`. Written on this device only: open `/items/{id}` with a page load to see it.
 */
export async function seedFullBook(
  page: Page,
  more: WorkFields = {},
): Promise<{
  book: Item;
  edition: Item;
  quote: BookQuote;
  recommender: Person;
  borrower: Person;
}> {
  const recommender = named("Camille");
  const borrower = named("Alex");
  const workId = `OL${Date.now()}W`;
  const book = buildItem({
    type: "book",
    title: "L'Anomalie",
    author: "Hervé Le Tellier",
    status: "read",
    finishedOn: parisDateKey(-2),
    rating: 4,
    notes: "Le genre de livre qu'on finit à 2 h du matin.",
    tags: ["roman", "avion"],
    seriesName: "Les Vols",
    seriesPosition: 1,
    mood: "intense",
    pace: "rapide",
    recommendedByPersonId: recommender.id,
    loanedToPersonId: borrower.id,
    loanedAt: parisDateKey(-1),
    notOwned: true,
    workId,
    publicationYear: 2020,
    publisher: "Gallimard",
    pageCount: 327,
    isbn: "9782072895098",
    genres: ["Roman"],
    synopsis: "Un avion se pose deux fois.",
    ...more,
  });
  const edition = buildItem({ type: "book", title: `${book.title} (poche)`, workId });
  const quote = buildBookQuote(book.id, "Le pire n'est jamais certain.", 112);
  await seedLocal(page, {
    persons: [recommender, borrower],
    items: [book, edition],
    bookQuotes: [quote],
  });
  return { book, edition, quote, recommender, borrower };
}

/** A book with a title, « À lire », nothing else. */
export async function seedBareBook(page: Page, title = "Jacaranda"): Promise<Item> {
  const book = buildItem({ type: "book", title });
  await seedLocal(page, { items: [book] });
  return book;
}

/** Far enough to be ahead of any run. */
export const REMINDER_DAY = "2030-01-15";

/**
 * A series « Vu » with every setting of FR-040: a citation, and a reminder, which lives on this
 * device once the browser may notify. Open `/items/{id}` with a page load to see it.
 */
export async function seedFullSeries(
  page: Page,
  more: WorkFields = {},
): Promise<{ series: Item; quote: MovieQuote; recommender: Person }> {
  // The headless browser refuses every notification: this one's owner said yes.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
  });
  const recommender = named("Camille");
  const series = buildItem({
    type: "movie",
    title: "Dix pour cent",
    mediaKind: "series",
    releaseYear: 2015,
    status: "watched",
    watchedAt: parisDateKey(-2),
    rating: 4,
    notes: "On les quitte à regret.",
    tags: ["drôle"],
    franchiseName: "L'agence",
    franchiseOrder: 1,
    mood: "joyeux",
    pace: "rapide",
    recommendedByPersonId: recommender.id,
    cast: ["Camille Cottin"],
    ...more,
  });
  const quote: MovieQuote = {
    id: randomUUID(),
    movieItemId: series.id,
    text: "On n'est pas une famille, on est une agence.",
    context: "Au bureau",
    createdAt: new Date().toISOString(),
    deletedAt: null,
    fieldsUpdatedAt: {},
  };
  await seedLocal(page, { persons: [recommender], items: [series], movieQuotes: [quote] });
  await page.evaluate(
    ([key, airDate]) => localStorage.setItem(key!, JSON.stringify({ enabled: true, airDate })),
    [`muni:movie-release-reminder:${series.id}`, REMINDER_DAY],
  );
  return { series, quote, recommender };
}

/** A series with a title, « À voir », nothing else. */
export async function seedBareSeries(page: Page, title = "Le Bureau des légendes"): Promise<Item> {
  const series = buildItem({ type: "movie", title, mediaKind: "series" });
  await seedLocal(page, { items: [series] });
  return series;
}

const TRACK_LINKS = {
  spotifyUrl: "https://open.spotify.com/track/0DiWol3AO6WpXZgp0goxAV",
  soundcloudUrl: "https://soundcloud.com/daftpunk/one-more-time",
};

/** A track « Écouté » with every field of FR-040. */
export async function seedFullTrack(
  page: Page,
  more: WorkFields = {},
): Promise<{ track: Item; recommender: Person }> {
  const recommender = named("Camille");
  const track = buildItem({
    type: "music_track",
    title: "One More Time",
    artist: "Daft Punk",
    album: "Discovery",
    releaseYear: 2001,
    status: "listened",
    rating: 4,
    notes: "Le morceau de la fin de soirée.",
    recommendedByPersonId: recommender.id,
    ...TRACK_LINKS,
    ...more,
  });
  await seedLocal(page, { persons: [recommender], items: [track] });
  return { track, recommender };
}

/** A track with a title and its artist, « À écouter », nothing else. */
export async function seedBareTrack(page: Page, title = "Nightcall"): Promise<Item> {
  const track = buildItem({ type: "music_track", title, artist: "Kavinsky" });
  await seedLocal(page, { items: [track] });
  return track;
}

/** An artist with every field of FR-040. */
export async function seedFullArtist(
  page: Page,
  more: WorkFields = {},
): Promise<{ artist: Item; recommender: Person }> {
  const recommender = named("Camille");
  const artist = buildItem({
    type: "music_artist",
    title: "Daft Punk",
    rating: 5,
    notes: "Vus à Nîmes, un soir d'été.",
    recommendedByPersonId: recommender.id,
    spotifyUrl: "https://open.spotify.com/artist/4tZwfgrHOc3mvqYlEYSvVi",
    soundcloudUrl: "https://soundcloud.com/daftpunk",
    ...more,
  });
  await seedLocal(page, { persons: [recommender], items: [artist] });
  return { artist, recommender };
}

/** An artist with a name, nothing else. */
export async function seedBareArtist(page: Page, name = "Kavinsky"): Promise<Item> {
  const artist = buildItem({ type: "music_artist", title: name });
  await seedLocal(page, { items: [artist] });
  return artist;
}

/** A shopping line with a quantity, a unit and a précision. */
export async function seedFullShopping(page: Page, more: WorkFields = {}): Promise<Item> {
  const line = buildItem({
    type: "shopping",
    title: "Pommes",
    ...shoppingQuantityPatch({ hundredths: 200, unit: "kg", note: "bio" }),
    ...more,
  });
  await seedLocal(page, { items: [line] });
  return line;
}

/** A name on the shopping list, nothing else. */
export async function seedBareShopping(page: Page, title = "Éponges"): Promise<Item> {
  const line = buildItem({ type: "shopping", title });
  await seedLocal(page, { items: [line] });
  return line;
}

/** A code project, for the ideas that belong to one. */
export async function seedProject(
  page: Page,
  name: string,
  more: Partial<CodeProject> = {},
): Promise<CodeProject> {
  const project: CodeProject = {
    id: randomUUID(),
    name,
    url: null,
    links: [],
    archivedAt: null,
    createdAt: new Date().toISOString(),
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { codeProjects: [project] });
  return project;
}

/** A day recorded on a project (`YYYY-MM-DD`). */
export async function seedProjectDay(
  page: Page,
  project: CodeProject,
  day: string,
  note: string | null = null,
): Promise<CodeProgress> {
  const row: CodeProgress = {
    id: codeProgressIdFor(project.id, day),
    projectId: project.id,
    progressOn: day,
    note,
    createdAt: `${day}T12:00:00.000Z`,
    deletedAt: null,
    fieldsUpdatedAt: {},
  };
  await seedLocal(page, { codeProgress: [row] });
  return row;
}

/** A project with every field of FR-040: its link, and yesterday with a note. */
export async function seedFullProject(
  page: Page,
  note = "Refonte du login.\nEt deux tests de plus.",
): Promise<{ project: CodeProject; day: CodeProgress }> {
  const project = await seedProject(page, "Carnet de recettes", {
    url: "https://forge.example/someone/carnet",
  });
  return { project, day: await seedProjectDay(page, project, localDay(-1), note) };
}

/** An open idea noted today, in no project. Open `/items/{id}` with a page load to see it. */
export async function seedIdea(page: Page, text: string, more: WorkFields = {}): Promise<Item> {
  const idea = buildItem({
    type: "idea",
    title: ideaTitleFromText(text),
    notes: text,
    status: "open",
    ...more,
  });
  await seedLocal(page, { items: [idea] });
  return idea;
}

/** An idea of a project, realised three days ago. */
export async function seedFullIdea(page: Page): Promise<{ idea: Item; project: CodeProject }> {
  const project = await seedProject(page, "Muni");
  const idea = await seedIdea(page, "Exporter les lectures\nen CSV, une ligne par livre", {
    status: "realized",
    projectId: project.id,
    realizedOn: parisDateKey(-3),
  });
  return { idea, project };
}

/** An ouvrage of recipes, as this device stores it. */
export async function seedCookbook(
  page: Page,
  title: string,
  more: { author?: string; isbn?: string } = {},
): Promise<Cookbook> {
  const createdAt = new Date().toISOString();
  const cookbook = newCookbook({ id: randomUUID(), title, createdAt, ...more });
  await seedLocal(page, { cookbooks: [cookbook] });
  return cookbook;
}

/**
 * A recipe with every field of FR-040; open `/items/{id}` to see it. Never cooked: a day already
 * there earns « Première recette cuisinée », whose toast can land under the next tap.
 */
export async function seedFullRecipe(
  page: Page,
  more: WorkFields = {},
): Promise<{ recipe: Item; cookbook: Cookbook }> {
  const cookbook = await seedCookbook(page, "Grand Livre", { author: "Paul Bocuse" });
  const recipe = buildItem({
    type: "recipe",
    title: "Crêpes",
    ingredients: [
      { quantity: "250 g", name: "farine" },
      { quantity: "3", name: "œufs" },
      { quantity: "", name: "sel" },
    ],
    steps: ["Mélanger la farine et les œufs.", "Laisser reposer une heure.", "Cuire à la poêle."],
    notes: "Encore meilleures le lendemain.",
    cookbookId: cookbook.id,
    sourcePage: "42",
    ...more,
  });
  await seedLocal(page, { items: [recipe] });
  return { recipe, cookbook };
}

/** A recipe with a title, nothing else. */
export async function seedBareRecipe(page: Page, title = "Gratin"): Promise<Item> {
  const recipe = buildItem({ type: "recipe", title });
  await seedLocal(page, { items: [recipe] });
  return recipe;
}

/** This month's goal: 3 books, without a réflexion. */
export async function seedBareGoal(page: Page, more: Partial<Goal> = {}): Promise<Goal> {
  const goal: Goal = {
    id: randomUUID(),
    title: "Lire 3 livres",
    periodKind: "month",
    ...periodForPreset("month", parisDateKey()),
    targetKind: "domain_count",
    metric: "books",
    targetCount: 3,
    status: "active",
    reflection: null,
    reflectionPromptDismissedAt: null,
    createdAt: new Date().toISOString(),
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { goals: [goal] });
  return goal;
}

/** The same with every field of FR-040. */
export const seedFullGoal = (page: Page, more: Partial<Goal> = {}): Promise<Goal> =>
  seedBareGoal(page, { reflection: "Lire le soir m'aide.\nMoins d'écran, aussi.", ...more });

/** A set with a title, « Prévu », nothing else. Open `/music-practice/dj-sets/{id}`. */
export async function seedBareDjSet(page: Page, more: Partial<DjSet> = {}): Promise<DjSet> {
  const djSet = buildDjSet({
    id: randomUUID(),
    title: "Set du salon",
    fieldsUpdatedAt: { title: `${Date.now()}-0-seed` },
    ...more,
  });
  await seedLocal(page, { musicPracticeDjSets: [djSet] });
  return djSet;
}

/** A set played two days ago, with what has no screen, and three lines, the second one linked. */
export async function seedFullDjSet(
  page: Page,
  more: Partial<DjSet> = {},
): Promise<{ djSet: DjSet; track: Item }> {
  const track = buildItem({ type: "music_track", title: "One More Time", artist: "Daft Punk" });
  await seedLocal(page, { items: [track] });
  const djSet = await seedBareDjSet(page, {
    title: "Anniversaire de Léa",
    status: "performed",
    performedAt: parisDateKey(-2),
    venue: "La Java",
    bpmRange: "120-126",
    notes: "Prévoir un câble.",
    setlist: [
      { sortOrder: 0, text: "Intro" },
      { sortOrder: 1, text: "One More Time (edit)", trackId: track.id },
      { sortOrder: 2, text: "Outro" },
    ],
    ...more,
  });
  return { djSet, track };
}

/** A piece being learned, with a title. Open `/music-practice/apprentissage/pieces/{id}`. */
export async function seedBarePiece(
  page: Page,
  more: Partial<LearningPiece> = {},
): Promise<LearningPiece> {
  const piece = buildLearningPiece({ id: randomUUID(), title: "Blackbird", ...more });
  await seedLocal(page, { musicPracticeLearningPieces: [piece] });
  return piece;
}

/** The same with its track, and notes, which have no screen. */
export async function seedFullPiece(page: Page): Promise<{ piece: LearningPiece; track: Item }> {
  const track = buildItem({ type: "music_track", title: "Blackbird", artist: "The Beatles" });
  await seedLocal(page, { items: [track] });
  const piece = await seedBarePiece(page, { linkedTrackId: track.id, notes: "Mesures 12 à 16." });
  return { piece, track };
}

/** A composition « En cours », at « Idée », with a title, nothing else. */
export async function seedBareComposition(
  page: Page,
  more: Partial<MusicComposition> = {},
): Promise<MusicComposition> {
  const composition: MusicComposition = {
    id: randomUUID(),
    title: "Nuit claire",
    status: "in_progress",
    startedAt: null,
    finishedAt: null,
    lastWorkedAt: null,
    genreStyle: null,
    tempoBpm: null,
    mood: null,
    notes: null,
    externalUrl: null,
    sessionNotes: [],
    linkedTrackIds: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...compositionTrackingDefaults(),
    stage: "idea",
    ...more,
  };
  await seedLocal(page, { musicPracticeCompositions: [composition] });
  return composition;
}

/** A composition « Terminée », at « Mixage », with every field of FR-040 and a linked track. */
export async function seedFullComposition(
  page: Page,
  more: Partial<MusicComposition> = {},
): Promise<{ composition: MusicComposition; track: Item }> {
  const track = buildItem({ type: "music_track", title: "Nightcall", artist: "Kavinsky" });
  await seedLocal(page, { items: [track] });
  const composition = await seedBareComposition(page, {
    title: "Lumière basse",
    status: "finished",
    finishedAt: parisDateKey(-3),
    stage: "mixing",
    nextObjective: "caler la basse",
    notes: "Une nappe, et la pluie derrière.\nGarder le souffle de la bande.",
    externalUrl: "https://example.org/lumiere-basse",
    genreStyle: "ambient",
    tempoBpm: 92,
    mood: "nocturne",
    linkedTrackIds: [track.id],
    ...more,
  });
  return { composition, track };
}

/** An instrument of the owner's, offered on every exercise. */
export async function seedInstrument(page: Page, name: string): Promise<PracticeInstrument> {
  const instrument = { id: randomUUID(), name, notes: null, deletedAt: null, fieldsUpdatedAt: {} };
  await seedLocal(page, { musicPracticeInstruments: [instrument] });
  return instrument;
}

/** An exercise of music with a title, nothing else. */
export async function seedBareExercise(
  page: Page,
  more: Partial<PracticeExercise> = {},
): Promise<PracticeExercise> {
  const exercise: PracticeExercise = {
    id: randomUUID(),
    title: "Arpèges",
    instrumentId: null,
    category: null,
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { musicPracticeExercises: [exercise] });
  return exercise;
}

/** The same with every field of FR-040. */
export async function seedFullExercise(
  page: Page,
  more: Partial<PracticeExercise> = {},
): Promise<{ exercise: PracticeExercise; instrument: PracticeInstrument }> {
  const instrument = await seedInstrument(page, "Guitare");
  const notes = "Positions 5 et 8.\nSans forcer.";
  const exercise = await seedBareExercise(page, { instrumentId: instrument.id, notes, ...more });
  return { exercise, instrument };
}

/** A plant with a name, nothing else: indoors, as quick add makes it. */
export async function seedBarePlant(page: Page, more: Partial<Plant> = {}): Promise<Plant> {
  const plant: Plant = {
    id: randomUUID(),
    title: "Ficus",
    locationTag: "indoor",
    notes: null,
    careProfileId: null,
    seasonalHints: [],
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { plants: [plant] });
  return plant;
}

/** The same with every field of FR-040. */
export const seedFullPlant = (page: Page, more: Partial<Plant> = {}): Promise<Plant> =>
  seedBarePlant(page, { notes: "Près de la fenêtre.\nPas trop d'eau l'hiver.", ...more });

/** A culture of the potager with a name, nothing else. */
export async function seedBareCulture(
  page: Page,
  more: Partial<VegetableCulture> = {},
): Promise<VegetableCulture> {
  const culture: VegetableCulture = {
    id: randomUUID(),
    title: "Tomates",
    locationNote: null,
    variety: null,
    notes: null,
    plantId: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { vegetableCultures: [culture] });
  return culture;
}

/** The same with every field of FR-040. */
export const seedFullCulture = (
  page: Page,
  more: Partial<VegetableCulture> = {},
): Promise<VegetableCulture> =>
  seedBareCulture(page, {
    variety: "Cœur de bœuf",
    locationNote: "Bac sud",
    notes: "Semées à la Saint-Joseph.\nTuteurer dès mai.",
    ...more,
  });

/** The year's reading goal of this device, or none; gives the year. */
export async function seedReadingGoal(page: Page, targetCount: number | null): Promise<string> {
  const year = new Date().getFullYear();
  const goals = targetCount === null ? [] : [{ year, targetCount, fieldsUpdatedAt: {} }];
  await page.evaluate(async (value) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("muni");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("meta", "readwrite");
      tx.objectStore("meta").put(value, "readingGoals");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, goals);
  return String(year);
}

/** The number stored for this year, or null. */
export async function storedReadingGoal(page: Page, year: string): Promise<number | null> {
  const lists = (await readStore(page, "meta", "rows")).filter(Array.isArray).flat() as unknown[];
  const goal = lists.find(
    (row): row is ReadingGoal =>
      typeof row === "object" && row !== null && (row as ReadingGoal).year === Number(year),
  );
  return goal?.targetCount ?? null;
}

/** Sets the year's goal on `/books/insights`, and waits for the write. */
export async function setReadingGoal(page: Page, targetCount: number): Promise<void> {
  await typeInField(page, "target", String(targetCount));
  await leaveField(page, "enter");
  await expect(page.getByTestId("undo-toast")).toBeVisible();
}

/** « 3 / 12 livres ». */
export async function expectReadingGoal(
  page: Page,
  finished: number,
  read: string,
  options?: { timeout: number },
): Promise<void> {
  await expect(page.getByTestId("reading-goal-count")).toHaveText(`${finished}\u00a0/`, options);
  await expect(fieldBox(page, "target").getByTestId("edit-read")).toHaveText(read);
}

/** A séance of sport with a title, nothing else. */
export async function seedBareSession(
  page: Page,
  more: Partial<FitnessSessionTemplate> = {},
): Promise<FitnessSessionTemplate> {
  const seance: FitnessSessionTemplate = {
    id: randomUUID(),
    title: "Haut du corps",
    sortOrder: 0,
    templateExercises: [],
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { fitnessSessionTemplates: [seance] });
  return seance;
}

/** The same with two exercises, the first one with a target and a note. */
export const seedFullSession = (
  page: Page,
  more: Partial<FitnessSessionTemplate> = {},
): Promise<FitnessSessionTemplate> =>
  seedBareSession(page, {
    templateExercises: [
      {
        exerciseId: "developpe-couche-barre",
        key: randomUUID(),
        defaultSetCount: 3,
        targetReps: 8,
        targetRepsMax: 12,
        targetLoadKg: 60,
        restSeconds: 120,
        notes: "Coudes rentrés.",
      },
      { exerciseId: "pompes", key: randomUUID(), defaultSetCount: 3, targetReps: 15 },
    ],
    ...more,
  });

/** An exercise of a workout: two sets of squats, without a note. */
export const loggedSquat = (more: Partial<LoggedExercise> = {}): LoggedExercise => ({
  exerciseId: "squat-barre",
  nameFrSnapshot: "Squat à la barre",
  sets: [
    { reps: 5, chargeKg: 80, done: true },
    { reps: 5, chargeKg: 80, done: true },
  ],
  ...more,
});

/** A finished workout with a title and its sets. Open `/fitness/workout/{id}`. */
export async function seedBareWorkout(
  page: Page,
  more: Partial<FitnessWorkoutLog> = {},
): Promise<FitnessWorkoutLog> {
  const day = parisDateKey(-1);
  const workout: FitnessWorkoutLog = {
    id: randomUUID(),
    status: "completed",
    calendarDate: day,
    sessionTemplateId: null,
    scheduledSessionId: null,
    title: "Jambes",
    startedAt: `${day}T17:00:00.000Z`,
    completedAt: `${day}T17:45:00.000Z`,
    catalogVersion: 1,
    loggedExercises: [loggedSquat()],
    recovery: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...more,
  };
  await seedLocal(page, { fitnessWorkoutLogs: [workout] });
  return workout;
}

/** The same with a note of the day. */
export const seedFullWorkout = (
  page: Page,
  more: Partial<FitnessWorkoutLog> = {},
): Promise<FitnessWorkoutLog> =>
  seedBareWorkout(page, {
    loggedExercises: [loggedSquat({ note: "Dos droit.\nDescendre plus lentement." })],
    ...more,
  });
