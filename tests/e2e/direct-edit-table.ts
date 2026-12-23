import { expect, type Locator, type Page } from "@playwright/test";

import {
  readStore,
  seedBareAchievement,
  seedFullAchievement,
  REMINDER_DAY,
  seedBareArtist,
  seedBareBook,
  seedBareDjSet,
  seedBareComposition,
  seedBareCulture,
  seedBareExercise,
  seedBareGoal,
  seedBarePiece,
  seedBarePlant,
  seedBareRecipe,
  seedBareSeries,
  seedBareSession,
  seedBareShopping,
  seedBareSouvenir,
  seedBareTrack,
  seedBareWorkout,
  seedFullArtist,
  seedFullIdea,
  seedFullProject,
  seedIdea,
  seedInstrument,
  seedProject,
  seedCookbook,
  seedFullBook,
  seedFullDjSet,
  seedFullComposition,
  seedFullCulture,
  seedFullExercise,
  seedFullGoal,
  seedFullPiece,
  seedFullPlant,
  seedFullRecipe,
  seedFullSeries,
  seedFullSession,
  seedFullShopping,
  seedFullSouvenir,
  seedFullTrack,
  seedFullWorkout,
  seedPerson,
  seedPlace,
  seedReadingGoal,
  storedReadingGoal,
  storedRow,
  type FieldPattern,
} from "./direct-edit-helpers";
import { t } from "./list-helpers";
import { parisDateKey } from "./today-helpers";

/**
 * 028 FR-040 as data (T2835): each page, its fields in the order of the page, the gesture of
 * each, and its « + » line. `direct-edit-table.spec.ts` walks the pages already built.
 *
 * When a stage builds its pages: raise `STAGE_BUILT`, give each its `walk`, and a `change` to each of
 * its fields. Names of the pages not built yet are the likely ones: the stage sets them.
 */
export const STAGE_BUILT: number = 6;
export const LAST_STAGE = 6;

/** How the walk changes a field once it is open. */
export type Change =
  /** Typed in place of the words. */
  | { type: string }
  /** A chip of the choices (`data-value`). */
  | { choose: string }
  /** The day before today, in the date sheet. */
  | { day: "yesterday" }
  /** A name of the shared picker. */
  | { pick: string }
  /** The tap itself changes it. */
  | { tap: true }
  /** A gesture of its own, on what the opening gave. */
  | { by: (opened: Locator, page: Page) => Promise<void> };

/** `quote:{id}`, `lineTrack:{id}`, `dayNote:{id}`: a family of fields; the walk takes the first. */
export type FieldRow = {
  field: string;
  pattern: FieldPattern;
  change?: Change;
  /** No toast: this gesture on the same control puts the value back (FR-022). */
  back?: Change;
};

export type Walk = {
  /** A thing with every field, and one with none: where each page is, once seeded. */
  full(page: Page): Promise<{ path: string; id: string }>;
  bare(page: Page): Promise<{ path: string; id: string }>;
  /** Shown once the page has read the device. */
  ready: string;
  /** What the device holds for it, without its stamps. */
  stored(page: Page, id: string): Promise<Record<string, unknown>>;
  /** What a page without anything still shows. */
  always: readonly string[];
};

/** What a page shows in another state only: a book being read has a page, and no stars. */
export type OtherState = {
  seed(page: Page): Promise<{ path: string; id: string }>;
  fields: readonly FieldRow[];
};

export type PageRow = {
  page: string;
  stage: 1 | 2 | 3 | 4 | 5 | 6;
  fields: readonly FieldRow[];
  /** The « + » line, in order; `|` marks where « Autres… » starts. */
  adds: readonly string[];
  walk?: Walk;
  other?: OtherState;
  /** « Modifier » then « OK », for its sets, exercises and date (decision 7). */
  keepsEdit?: true;
};

const line = (field: string, change?: Change): FieldRow => ({ field, pattern: "line", change });
const text = (field: string, change?: Change): FieldRow => ({ field, pattern: "text", change });
const choice = (field: string, change?: Change): FieldRow => ({ field, pattern: "choice", change });
const date = (field: string, change?: Change): FieldRow => ({ field, pattern: "date", change });
const people = (field: string, change?: Change): FieldRow => ({ field, pattern: "people", change });
const toggle = (field: string, change?: Change, back?: Change): FieldRow => ({
  field,
  pattern: "toggle",
  change,
  back,
});
const number = (field: string, change?: Change): FieldRow => ({ field, pattern: "number", change });
const person = (field: string, change?: Change): FieldRow => ({ field, pattern: "person", change });
const link = (field: string, change?: Change): FieldRow => ({ field, pattern: "link", change });
const lines = (field: string, change?: Change): FieldRow => ({ field, pattern: "lines", change });
/** Rows that open their own sheet. */
const rows = (field: string, change: Change, back: Change): FieldRow => ({
  field,
  pattern: "rows",
  change,
  back,
});
const tags = (field: string, change?: Change): FieldRow => ({ field, pattern: "tags", change });
const pair = (field: string, change?: Change): FieldRow => ({ field, pattern: "pair", change });

/** What the pickers can offer, besides what the full page already holds. */
export const KNOWN = {
  person: "Camille",
  place: "Annecy",
  otherPerson: "Alex",
  book: "Vol de nuit",
  project: "Carnet",
  track: "Midnight City",
  cookbook: "Desserts faciles",
  instrument: "Piano",
} as const;

/** A status, a star, « Je ne sais plus » in the sheet of a finish day: one tap by its name. */
const press = (role: "tab" | "radio" | "button", name: string): Change => ({
  by: (opened) => opened.getByRole(role, { name, exact: true }).tap(),
});

/** A name of the small sheet, which closes on it; the loan's stays open on its day. */
const name = (who: string, sheet: "closes" | "stays" = "closes"): Change => ({
  async by(opened, page) {
    const option = opened.getByTestId("person-sheet-option").filter({ hasText: who });
    await option.tap();
    if (sheet === "closes") return;
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
  },
});

const anotherEdition: Change = {
  by: (opened) => opened.getByRole("button", { name: KNOWN.book }).tap(),
};

/** « Date de diffusion », another day than the one it has. */
const anotherAirDate: Change = {
  async by(opened, page) {
    await opened.getByTestId("reminder-sheet-date").tap();
    await page.getByTestId("date-sheet-other").tap();
    const days = page.getByTestId("date-sheet");
    await days.getByTestId("date-sheet-input").fill(REMINDER_DAY.replace("2030", "2029"));
    // Not Return: it would go to the phone's own picker, open over the field.
    await days.getByRole("button", { name: t("action.close"), exact: true }).tap();
    await expect(days).toHaveCount(0);
    await expect(opened.getByTestId("reminder-sheet-on")).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
  },
};

const souvenirWalk: Walk = {
  async full(page) {
    await seedPerson(page, KNOWN.person);
    await seedPlace(page, KNOWN.place);
    const { souvenir } = await seedFullSouvenir(page);
    return { path: `/souvenirs/${souvenir.id}`, id: souvenir.id };
  },
  async bare(page) {
    const { id } = await seedBareSouvenir(page);
    return { path: `/souvenirs/${id}`, id };
  },
  ready: "[data-field=title]",
  async stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, "souvenirs", id))!;
    return values;
  },
  always: ["favourite", "date", "title"],
};

const achievementWalk: Walk = {
  async full(page) {
    await seedBareBook(page, KNOWN.book);
    const { id } = (await seedFullAchievement(page)).achievement;
    return { path: `/progression/realisations/${id}`, id };
  },
  async bare(page) {
    const { id } = await seedBareAchievement(page);
    return { path: `/progression/realisations/${id}`, id };
  },
  ready: "[data-field=title]",
  async stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, "achievements", id))!;
    return values;
  },
  always: ["date", "title", "links"],
};

/** Every book, film and citation of the device, and its reminders: an edition writes two books. */
async function storedWorks(page: Page): Promise<Record<string, unknown>> {
  const works: Record<string, unknown> = {};
  for (const store of ["items", "bookQuotes", "movieQuotes"]) {
    const rows = (await readStore(page, store, "rows")) as Record<string, unknown>[];
    for (const { fieldsUpdatedAt: _stamps, ...values } of rows) works[String(values.id)] = values;
  }
  const reminders = await page.evaluate(() =>
    Object.entries({ ...localStorage })
      .filter(([key]) => key.startsWith("muni:movie-release-reminder:"))
      .map(([key, value]) => [key, JSON.parse(value as string) as { enabled: boolean }] as const)
      // Turned off is the same as never set.
      .filter(([, { enabled }]) => enabled),
  );
  return { ...works, ...Object.fromEntries(reminders) };
}

const tickLevels: Change = {
  by: (opened) => opened.getByTestId("composition-check-mixing.levels").tap(),
};

const compositionPath = ({ id }: { id: string }) => ({
  path: `/music-practice/compositions/${id}`,
  id,
});

const compositionWalk: Walk = {
  async full(page) {
    await seedBareTrack(page, KNOWN.track);
    return compositionPath((await seedFullComposition(page)).composition);
  },
  bare: async (page) => compositionPath(await seedBareComposition(page)),
  ready: "[data-field=title]",
  async stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, "musicPracticeCompositions", id))!;
    return values;
  },
  always: ["title", "stage", "checklist"],
};

const itemPath = ({ id }: { id: string }) => ({ path: `/items/${id}`, id });

const bookWalk: Walk = {
  async full(page) {
    await seedBareBook(page, KNOWN.book);
    return itemPath((await seedFullBook(page)).book);
  },
  async bare(page) {
    return itemPath(await seedBareBook(page));
  },
  ready: "[data-field=title]",
  stored: storedWorks,
  always: ["title", "status"],
};

const seriesWalk: Walk = {
  async full(page) {
    await seedPerson(page, KNOWN.otherPerson);
    return itemPath((await seedFullSeries(page)).series);
  },
  async bare(page) {
    return itemPath(await seedBareSeries(page));
  },
  ready: "[data-field=title]",
  stored: storedWorks,
  always: ["title", "status"],
};

const artistWalk: Walk = {
  async full(page) {
    await seedPerson(page, KNOWN.otherPerson);
    return itemPath((await seedFullArtist(page)).artist);
  },
  async bare(page) {
    return itemPath(await seedBareArtist(page));
  },
  ready: "[data-field=title]",
  stored: storedWorks,
  always: ["title", "stars"],
};

const trackWalk: Walk = {
  async full(page) {
    await seedPerson(page, KNOWN.otherPerson);
    return itemPath((await seedFullTrack(page)).track);
  },
  async bare(page) {
    return itemPath(await seedBareTrack(page));
  },
  ready: "[data-field=title]",
  stored: storedWorks,
  always: ["title", "artist", "status"],
};

const shoppingWalk: Walk = {
  async full(page) {
    return itemPath(await seedFullShopping(page));
  },
  async bare(page) {
    return itemPath(await seedBareShopping(page));
  },
  ready: "[data-field=title]",
  stored: storedWorks,
  always: ["title", "quantity", "unit", "inBasket"],
};

/** « Quantité », typed between − and +. */
const typedNumber = (text: string): Change => ({
  async by(opened) {
    await opened.fill(text);
    await opened.press("Enter");
  },
});

/** A chip of the units. */
const unit = (value: string): Change => ({
  by: (opened) => opened.getByTestId(`detail-quantity-unit-${value}`).tap(),
});

const ideaWalk: Walk = {
  async full(page) {
    await seedProject(page, KNOWN.project);
    return itemPath((await seedFullIdea(page)).idea);
  },
  async bare(page) {
    return itemPath(await seedIdea(page, "Un hamac"));
  },
  ready: "[data-field=text]",
  stored: storedWorks,
  always: ["text", "status"],
};

/** Its ouvrages too: the author and the ISBN are theirs. */
const recipeWalk: Walk = {
  async full(page) {
    await seedCookbook(page, KNOWN.cookbook);
    return itemPath((await seedFullRecipe(page)).recipe);
  },
  async bare(page) {
    return itemPath(await seedBareRecipe(page));
  },
  ready: "[data-field=title]",
  async stored(page) {
    const rows = [
      ...(await readStore(page, "items", "rows")),
      ...(await readStore(page, "cookbooks", "rows")),
    ] as Record<string, unknown>[];
    return Object.fromEntries(
      rows.map(({ fieldsUpdatedAt: _stamps, ...values }) => [String(values.id), values]),
    );
  },
  always: ["title"],
};

/** The sheet stays open on the page of the ouvrage. */
const anotherCookbook: Change = {
  async by(opened, page) {
    const option = opened.getByTestId("recipe-source-option").filter({ hasText: KNOWN.cookbook });
    await option.tap();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await opened.getByTestId("recipe-source-page").fill("7");
    await page.keyboard.press("Escape");
  },
};

/** A person's page or a place's, « Un mot » included or not. */
const entityWalk = (
  seed: typeof seedPerson | typeof seedPlace,
  store: "persons" | "places",
  route: string,
): Walk => {
  const page = ({ id }: { id: string }) => ({ path: `${route}/${id}`, id });
  return {
    full: async (on) => page(await seed(on, "Chez Léa", { note: "Au bord de l'eau." })),
    bare: async (on) => page(await seed(on, "Chez Tom")),
    ready: "[data-field=name]",
    async stored(on, id) {
      const row = await storedRow<{ id: string } & Record<string, unknown>>(on, store, id);
      const { fieldsUpdatedAt: _stamps, ...values } = row!;
      return values;
    },
    always: ["name"],
  };
};

const goalWalk: Walk = {
  async full(page) {
    const { id } = await seedFullGoal(page);
    return { path: `/progression/objectifs/${id}`, id };
  },
  async bare(page) {
    const { id } = await seedBareGoal(page);
    return { path: `/progression/objectifs/${id}`, id };
  },
  ready: "[data-field=title]",
  async stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, "goals", id))!;
    return values;
  },
  always: ["title", "period", "follow"],
};

/** One goal a year, on this device only: the page without anything is the same one. */
const readingGoalWalk: Walk = {
  full: async (page) => ({ path: "/books/insights", id: await seedReadingGoal(page, 12) }),
  bare: async (page) => ({ path: "/books/insights", id: await seedReadingGoal(page, null) }),
  ready: "[data-testid=reading-goal]",
  stored: async (page, year) => ({ target: await storedReadingGoal(page, year) }),
  always: [],
};

/** The project and its days: a note is the day's. */
const projectWalk: Walk = {
  async full(page) {
    const { id } = (await seedFullProject(page)).project;
    return { path: `/projects/${id}`, id };
  },
  async bare(page) {
    const { id } = await seedProject(page, "Muni");
    return { path: `/projects/${id}`, id };
  },
  ready: "[data-field=name]",
  async stored(page) {
    const rows = [
      ...(await readStore(page, "codeProjects", "rows")),
      ...(await readStore(page, "codeProgress", "rows")),
    ] as Record<string, unknown>[];
    return Object.fromEntries(
      rows.map(({ fieldsUpdatedAt: _stamps, ...values }) => [String(values.id), values]),
    );
  },
  always: ["name"],
};

/** A row of the music practice stores. */
const practiceWalk = (
  store: "musicPracticeDjSets" | "musicPracticeLearningPieces",
  route: string,
  seeds: { full(page: Page): Promise<{ id: string }>; bare(page: Page): Promise<{ id: string }> },
  always: readonly string[],
): Walk => {
  const at = ({ id }: { id: string }) => ({ path: `${route}/${id}`, id });
  return {
    async full(page) {
      await seedBareTrack(page, KNOWN.track);
      return at(await seeds.full(page));
    },
    bare: async (page) => at(await seeds.bare(page)),
    ready: "[data-field=title]",
    async stored(page, id) {
      const row = await storedRow<{ id: string } & Record<string, unknown>>(page, store, id);
      const { fieldsUpdatedAt: _stamps, ...values } = row!;
      return values;
    },
    always,
  };
};

const djSetWalk = practiceWalk(
  "musicPracticeDjSets",
  "/music-practice/dj-sets",
  { full: async (page) => (await seedFullDjSet(page)).djSet, bare: seedBareDjSet },
  ["title", "status", "setlist"],
);
const pieceWalk = practiceWalk(
  "musicPracticeLearningPieces",
  "/music-practice/apprentissage/pieces",
  { full: async (page) => (await seedFullPiece(page)).piece, bare: seedBarePiece },
  ["title", "status"],
);

/** The phone's own list of choices. */
const select = (value: string): Change => ({
  by: async (opened) => void (await opened.getByRole("combobox").selectOption(value)),
});

const anotherTrack: Change = {
  by: (opened) => opened.getByRole("button", { name: KNOWN.track }).tap(),
};

const exerciseWalk: Walk = {
  async full(page) {
    await seedInstrument(page, KNOWN.instrument);
    const { id } = (await seedFullExercise(page)).exercise;
    return { path: `/music-practice/apprentissage/exercises/${id}`, id };
  },
  async bare(page) {
    // « + Instrument » shows only when there is one to choose.
    await seedInstrument(page, "Basse");
    const { id } = await seedBareExercise(page);
    return { path: `/music-practice/apprentissage/exercises/${id}`, id };
  },
  ready: "[data-field=title]",
  async stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, "musicPracticeExercises", id))!;
    return values;
  },
  always: ["title"],
};

const storedIn = (store: string): Walk["stored"] =>
  async function stored(page, id) {
    const { fieldsUpdatedAt: _stamps, ...values } = (await storedRow<
      { id: string } & Record<string, unknown>
    >(page, store, id))!;
    return values;
  };

const plantPath = ({ id }: { id: string }) => ({ path: `/plants/${id}`, id });
const plantWalk: Walk = {
  full: async (page) => plantPath(await seedFullPlant(page)),
  bare: async (page) => plantPath(await seedBarePlant(page)),
  ready: "[data-field=title]",
  stored: storedIn("plants"),
  always: ["title", "location"],
};

const culturePath = ({ id }: { id: string }) => ({ path: `/plants/potager/${id}`, id });
const cultureWalk: Walk = {
  full: async (page) => culturePath(await seedFullCulture(page)),
  bare: async (page) => culturePath(await seedBareCulture(page)),
  ready: "[data-field=title]",
  stored: storedIn("vegetableCultures"),
  always: ["title"],
};

const sessionPath = ({ id }: { id: string }) => ({ path: `/fitness/sessions/${id}`, id });

const sessionWalk: Walk = {
  full: async (page) => sessionPath(await seedFullSession(page)),
  bare: async (page) => sessionPath(await seedBareSession(page)),
  ready: "[data-field=title]",
  stored: storedIn("fitnessSessionTemplates"),
  always: ["title"],
};

/** The note of an exercise, in the sheet of its target, which « OK » saves (019). */
const exerciseNote = (note: string): Change => ({
  async by(opened) {
    await opened.getByTestId("fitness-target-note").fill(note);
    await opened.getByTestId("fitness-target-done").tap();
  },
});

/** Finished, or live: a title and nothing else to touch directly. */
const workoutWalk = (more: Parameters<typeof seedBareWorkout>[1], done: boolean): Walk => {
  const at = ({ id }: { id: string }) => ({ path: `/fitness/workout/${id}`, id });
  return {
    full: async (page) => at(await (done ? seedFullWorkout : seedBareWorkout)(page, more)),
    bare: async (page) => at(await seedBareWorkout(page, more)),
    ready: "[data-field=title]",
    stored: storedIn("fitnessWorkoutLogs"),
    always: ["title"],
  };
};

const ONE_STAR = t("rating.stars_one").replace("{count}", "1");

export const TABLE: readonly PageRow[] = [
  {
    page: "Souvenir",
    stage: 1,
    fields: [
      toggle("favourite", { tap: true }),
      date("date", { day: "yesterday" }),
      line("title", { type: "Dîner chez Léa et Tom" }),
      choice("mood", { choose: "apaisant" }),
      text("body", { type: "Un seul mot : encore.\n\nEt un autre." }),
      people("with", { pick: KNOWN.person }),
      people("where", { pick: KNOWN.place }),
    ],
    adds: ["body", "mood", "with", "where"],
    walk: souvenirWalk,
  },
  {
    page: "Livre",
    stage: 2,
    fields: [
      line("title", { type: "L'Anomalie, relu" }),
      line("author", { type: "H. Le Tellier" }),
      person("recommendedBy", name(KNOWN.otherPerson)),
      // The chip of the header; its question shows on the page only right after « Lu ».
      date("finishedOn", { day: "yesterday" }),
      choice("stars", press("radio", ONE_STAR)),
      choice("status", press("tab", t("status.reading"))),
      toggle("notOwned", { tap: true }),
      text("notes", { type: "Relu d'une traite." }),
      tags("tags", { type: "train" }),
      pair("series", { type: "Les Doubles" }),
      choice("mood", { choose: "apaisant" }),
      choice("pace", { choose: "lent" }),
      person("loan", name(KNOWN.person, "stays")),
      pair("quote:{id}", { type: "Rien n'est jamais certain." }),
      people("edition", anotherEdition),
    ],
    // « author » isn't in FR-040: a book added by hand can lack one, and nothing else adds it.
    adds: [
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "|",
      "author",
      "mood",
      "pace",
      "series",
      "notOwned",
      "edition",
    ],
    walk: bookWalk,
    other: {
      seed: async (page) =>
        itemPath(
          (await seedFullBook(page, { status: "reading", finishedOn: null, pagesRead: 212 })).book,
        ),
      fields: [number("page", { type: "230" })],
    },
  },
  {
    page: "Film, série",
    stage: 2,
    fields: [
      line("title", { type: "Dix pour cent, revu" }),
      person("recommendedBy", name(KNOWN.otherPerson)),
      date("finishedOn", press("button", t("finishDate.unknown"))),
      choice("stars", press("radio", ONE_STAR)),
      choice("status", press("tab", t("status.paused"))),
      text("notes", { type: "Revue d'une traite." }),
      tags("tags", { type: "canapé" }),
      pair("saga", { type: "Les agents" }),
      choice("mood", { choose: "apaisant" }),
      choice("pace", { choose: "lent" }),
      date("reminder", anotherAirDate),
      pair("quote:{id}", { type: "On est une famille." }),
    ],
    adds: ["notes", "recommendedBy", "tags", "saga", "|", "mood", "pace", "reminder"],
    walk: seriesWalk,
  },
  {
    page: "Recette",
    stage: 3,
    fields: [
      line("title", { type: "Crêpes fines" }),
      lines("ingredients", { type: "farine de sarrasin" }),
      lines("steps", { type: "Tout mélanger." }),
      text("notes", { type: "À refaire." }),
      person("source", anotherCookbook),
    ],
    adds: ["ingredients", "steps", "notes", "source"],
    walk: recipeWalk,
  },
  {
    page: "Courses",
    stage: 3,
    fields: [
      line("title", { type: "Pommes à cuire" }),
      { ...number("quantity", typedNumber("3")), back: typedNumber("2") },
      { ...choice("unit", unit("g")), back: unit("kg") },
      line("quantityNote", { type: "les moins chères" }),
      { ...toggle("inBasket", { tap: true }), back: { tap: true } },
    ],
    adds: ["quantityNote"],
    walk: shoppingWalk,
  },
  {
    page: "Artiste",
    stage: 3,
    fields: [
      line("title", { type: "Daft Punk (live)" }),
      person("recommendedBy", name(KNOWN.otherPerson)),
      choice("stars", press("radio", ONE_STAR)),
      text("notes", { type: "Vus deux fois." }),
      link("spotify", { type: "https://open.spotify.com/artist/2" }),
      link("soundcloud", { type: "https://soundcloud.com/autre" }),
    ],
    adds: ["notes", "recommendedBy", "spotify", "soundcloud"],
    walk: artistWalk,
  },
  {
    page: "Morceau",
    stage: 3,
    fields: [
      line("title", { type: "Aerodynamic" }),
      line("artist", { type: "Air" }),
      person("recommendedBy", name(KNOWN.otherPerson)),
      choice("stars", press("radio", ONE_STAR)),
      choice("status", press("tab", t("status.to_listen"))),
      text("notes", { type: "À remettre en voiture." }),
      line("album", { type: "Homework" }),
      number("year", { type: "1997" }),
      link("spotify", { type: "https://open.spotify.com/track/2" }),
      link("soundcloud", { type: "https://soundcloud.com/autre/titre" }),
    ],
    adds: ["notes", "recommendedBy", "album", "year", "|", "spotify", "soundcloud"],
    walk: trackWalk,
  },
  {
    page: "Idée",
    stage: 3,
    fields: [
      text("text", { type: "Exporter les lectures\nen CSV, une ligne par jour" }),
      people("project", {
        by: (opened) => opened.getByRole("button", { name: KNOWN.project, exact: true }).tap(),
      }),
      date("realizedOn", { day: "yesterday" }),
      choice("status", { by: (opened) => opened.getByTestId("idea-archive").tap() }),
    ],
    adds: [],
    walk: ideaWalk,
  },
  {
    page: "Objectif",
    stage: 4,
    fields: [
      line("title", { type: "Lire 3 romans" }),
      text("reflection", { type: "Le matin, dans le train." }),
      date("period", { by: (opened) => opened.getByTestId("goal-period-year").tap() }),
      choice("follow", {
        async by(opened, page) {
          await opened.getByTestId("goal-type-done").tap();
          await page.keyboard.press("Escape");
        },
      }),
    ],
    adds: ["reflection"],
    walk: goalWalk,
  },
  {
    page: "Réalisation",
    stage: 4,
    fields: [
      date("date", { day: "yesterday" }),
      line("title", { type: "Semi-marathon de Paris" }),
      text("body", { type: "21 km, enfin.\n\nEt un autre." }),
      people("links", { pick: KNOWN.book }),
    ],
    adds: ["body"],
    walk: achievementWalk,
  },
  {
    page: "Personne",
    stage: 4,
    fields: [
      line("name", { type: "Léa Martin" }),
      text("note", { type: "Ma cousine.\n\nToujours partante." }),
    ],
    adds: ["note"],
    walk: entityWalk(seedPerson, "persons", "/people"),
  },
  {
    page: "Lieu",
    stage: 4,
    fields: [
      line("name", { type: "Annecy-le-Vieux" }),
      text("note", { type: "Le bistrot du coin.\n\nFermé le lundi." }),
    ],
    adds: ["note"],
    walk: entityWalk(seedPlace, "places", "/places"),
  },
  {
    page: "Projet de code",
    stage: 5,
    // `note`: of each day of « Tes avancées », which is its own thing.
    fields: [
      line("name", { type: "Carnet de cuisine" }),
      link("url", { type: "https://forge.example/someone/cuisine" }),
      text("note", { type: "Refonte du login, suite." }),
    ],
    adds: ["url"],
    walk: projectWalk,
  },
  {
    page: "Composition",
    stage: 5,
    fields: [
      line("title", { type: "Aube" }),
      date("finishedAt", { day: "yesterday" }),
      choice("stage", { by: (opened) => opened.getByTestId("composition-stage-mastering").tap() }),
      toggle("checklist", tickLevels, tickLevels),
      line("nextObjective", { type: "ouvrir les aigus" }),
      text("notes", { type: "Plus de souffle.\n\nMoins de basse." }),
      link("externalUrl", { type: "https://example.org/maquette-2" }),
      line("genreStyle", { type: "dub" }),
      number("tempoBpm", { type: "124" }),
      line("mood", { type: "lumineuse" }),
      people("linkedTrackIds", {
        async by(opened, page) {
          await opened.getByRole("button", { name: KNOWN.track }).tap();
          await expect(opened.getByTestId("composition-track-selected").last()).toContainText(
            KNOWN.track,
          );
          await page.keyboard.press("Escape");
        },
      }),
    ],
    adds: [
      "nextObjective",
      "notes",
      "externalUrl",
      "genreStyle",
      "|",
      "tempoBpm",
      "mood",
      "linkedTrackIds",
    ],
    walk: compositionWalk,
    // « Sorti »: its day takes the place of the finish day.
    other: {
      async seed(page) {
        const { composition } = await seedFullComposition(page, {
          stage: "released",
          releasedOn: parisDateKey(-3),
        });
        return compositionPath(composition);
      },
      fields: [date("releasedOn", { day: "yesterday" })],
    },
  },
  {
    page: "Set DJ",
    stage: 5,
    fields: [
      line("title", { type: "Anniversaire de Léa et Tom" }),
      choice("status", select("cancelled")),
      date("playedOn", { day: "yesterday" }),
      lines("setlist", { type: "Une longue intro" }),
      people("lineTrack:{id}", anotherTrack),
    ],
    adds: [],
    walk: djSetWalk,
  },
  {
    page: "Morceau en apprentissage",
    stage: 5,
    fields: [
      line("title", { type: "Julia" }),
      choice("status", select("comfortable")),
      people("track", anotherTrack),
    ],
    adds: ["track"],
    walk: pieceWalk,
  },
  {
    page: "Exercice de musique",
    stage: 5,
    // The instrument reads in « Rangement », under the notes (FR-041).
    fields: [
      line("title", { type: "Arpèges mineurs" }),
      text("notes", { type: "Lentement.\n\nPuis à 90." }),
      choice("instrument", {
        by: (opened) => opened.getByRole("button", { name: KNOWN.instrument, exact: true }).tap(),
      }),
    ],
    adds: ["instrument", "notes"],
    walk: exerciseWalk,
  },
  {
    page: "Plante",
    stage: 6,
    fields: [
      line("title", { type: "Ficus lyrata" }),
      // Its three chips are always there.
      choice("location", { choose: "outdoor" }),
      text("notes", { type: "Rempoté.\n\nÀ l'ombre." }),
    ],
    adds: ["notes"],
    walk: plantWalk,
  },
  {
    page: "Potager",
    stage: 6,
    fields: [
      line("title", { type: "Tomates cerises" }),
      line("variety", { type: "Noire de Crimée" }),
      line("locationNote", { type: "Bac 3" }),
      text("notes", { type: "Pincer.\n\nArroser au pied." }),
    ],
    adds: ["variety", "locationNote", "notes"],
    walk: cultureWalk,
  },
  {
    page: "Séance (modèle)",
    stage: 6,
    // Nothing is typed in the list: an exercise opens its sheet, where it is put back as well.
    fields: [
      line("title", { type: "Dos et bras" }),
      rows("exercises", exerciseNote("Lentement."), exerciseNote("Coudes rentrés.")),
    ],
    adds: [],
    walk: sessionWalk,
  },
  {
    page: "Entraînement terminé",
    stage: 6,
    keepsEdit: true,
    fields: [
      line("title", { type: "Jambes, lourd" }),
      text("dayNote:{id}", { type: "Dos droit.\n\nTalons au sol." }),
    ],
    // One per exercise, in the corner of its card.
    adds: ["dayNote:{id}"],
    walk: workoutWalk({}, true),
  },
  {
    page: "Entraînement en cours",
    stage: 6,
    // « Note du jour » keeps its sheet there (019).
    fields: [line("title", { type: "Jambes, lourd" })],
    adds: [],
    walk: workoutWalk({ status: "in_progress", completedAt: null }, false),
  },
  {
    page: "Objectif de lecture",
    stage: 6,
    fields: [number("target", { type: "20" })],
    adds: ["target"],
    walk: readingGoalWalk,
  },
];

export const isBuilt = ({ stage }: PageRow): boolean => stage <= STAGE_BUILT;

export const builtPages = TABLE.filter(isBuilt);
