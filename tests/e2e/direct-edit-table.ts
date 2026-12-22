import type { Page } from "@playwright/test";

import {
  seedBareSouvenir,
  seedFullSouvenir,
  seedPerson,
  seedPlace,
  storedRow,
  type FieldPattern,
} from "./direct-edit-helpers";

/**
 * 028 FR-040 as data (T2835): each page, its fields in the order of the page, the gesture of
 * each, and its « + » line. `direct-edit-table.spec.ts` walks the pages already built.
 *
 * When a stage builds a page: raise `STAGE_BUILT`, give the page its `walk`, and a `change` to
 * each of its fields. Names of the pages not built yet are the likely ones: the stage sets them.
 */
export const STAGE_BUILT: number = 1;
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
  | { tap: true };

export type FieldRow = { field: string; pattern: FieldPattern; change?: Change };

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

export type PageRow = {
  page: string;
  stage: 1 | 2 | 3 | 4 | 5 | 6;
  fields: readonly FieldRow[];
  /** The « + » line, in order; `|` marks where « Autres… » starts. */
  adds: readonly string[];
  walk?: Walk;
};

const line = (field: string, change?: Change): FieldRow => ({ field, pattern: "line", change });
const text = (field: string, change?: Change): FieldRow => ({ field, pattern: "text", change });
const choice = (field: string, change?: Change): FieldRow => ({ field, pattern: "choice", change });
const date = (field: string, change?: Change): FieldRow => ({ field, pattern: "date", change });
const people = (field: string, change?: Change): FieldRow => ({ field, pattern: "people", change });
const toggle = (field: string, change?: Change): FieldRow => ({ field, pattern: "toggle", change });
const number = (field: string): FieldRow => ({ field, pattern: "number" });
const person = (field: string): FieldRow => ({ field, pattern: "person" });
const link = (field: string): FieldRow => ({ field, pattern: "link" });
const lines = (field: string): FieldRow => ({ field, pattern: "lines" });
const tags = (field: string): FieldRow => ({ field, pattern: "tags" });
const pair = (field: string): FieldRow => ({ field, pattern: "pair" });

/** Someone and somewhere the picker can offer, besides those already on the souvenir. */
export const KNOWN = { person: "Camille", place: "Annecy" } as const;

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
      line("title"),
      line("author"),
      person("recommendedBy"),
      toggle("notOwned"),
      choice("status"),
      choice("stars"),
      number("page"),
      date("finishedOn"),
      text("notes"),
      tags("tags"),
      pair("series"),
      choice("mood"),
      choice("pace"),
      person("loan"),
      pair("quote:{id}"),
      people("edition"),
    ],
    adds: [
      "notes",
      "recommendedBy",
      "tags",
      "loan",
      "|",
      "mood",
      "pace",
      "series",
      "notOwned",
      "edition",
    ],
  },
  {
    page: "Film, série",
    stage: 2,
    fields: [
      line("title"),
      person("recommendedBy"),
      choice("status"),
      choice("stars"),
      date("finishedOn"),
      text("notes"),
      tags("tags"),
      pair("saga"),
      choice("mood"),
      choice("pace"),
      date("reminder"),
      pair("quote:{id}"),
    ],
    adds: ["notes", "recommendedBy", "tags", "saga", "|", "mood", "pace", "reminder"],
  },
  {
    page: "Recette",
    stage: 3,
    fields: [line("title"), lines("ingredients"), lines("steps"), text("notes"), pair("source")],
    adds: ["ingredients", "steps", "notes", "source"],
  },
  {
    page: "Courses",
    stage: 3,
    fields: [
      line("title"),
      number("quantity"),
      choice("unit"),
      line("precision"),
      toggle("inBasket"),
    ],
    adds: ["precision"],
  },
  {
    page: "Artiste",
    stage: 3,
    fields: [
      line("title"),
      person("recommendedBy"),
      choice("stars"),
      text("notes"),
      link("spotify"),
      link("soundcloud"),
    ],
    adds: ["notes", "recommendedBy", "spotify", "soundcloud"],
  },
  {
    page: "Morceau",
    stage: 3,
    fields: [
      line("title"),
      line("artist"),
      person("recommendedBy"),
      choice("status"),
      choice("stars"),
      text("notes"),
      line("album"),
      number("year"),
      link("spotify"),
      link("soundcloud"),
    ],
    adds: ["notes", "recommendedBy", "album", "year", "|", "spotify", "soundcloud"],
  },
  {
    page: "Idée",
    stage: 3,
    fields: [text("text"), choice("status"), people("project"), date("realizedOn")],
    adds: [],
  },
  {
    page: "Objectif",
    stage: 4,
    fields: [line("title"), date("period"), number("follow"), text("reflection")],
    adds: ["reflection"],
  },
  {
    page: "Réalisation",
    stage: 4,
    fields: [line("title"), date("date"), text("body"), people("links")],
    adds: ["body"],
  },
  {
    page: "Personne, lieu",
    stage: 4,
    fields: [line("name"), line("note")],
    adds: ["note"],
  },
  {
    page: "Projet de code",
    stage: 5,
    fields: [line("name"), link("url"), text("day:{date}")],
    adds: ["url"],
  },
  {
    page: "Composition",
    stage: 5,
    fields: [
      line("title"),
      choice("stage"),
      lines("checklist"),
      text("nextSession"),
      line("style"),
      number("tempo"),
      line("mood"),
      text("notes"),
      link("url"),
      date("releasedOn"),
      date("finishedOn"),
      people("tracks"),
    ],
    adds: ["nextSession", "notes", "url", "style", "|", "tempo", "mood", "tracks"],
  },
  {
    page: "Set DJ",
    stage: 5,
    fields: [line("title"), choice("status"), date("playedOn"), lines("setlist")],
    adds: [],
  },
  {
    page: "Morceau en apprentissage",
    stage: 5,
    fields: [line("title"), choice("status"), people("track")],
    adds: ["track"],
  },
  {
    page: "Exercice de musique",
    stage: 5,
    fields: [line("title"), choice("instrument"), text("notes")],
    adds: ["instrument", "notes"],
  },
  {
    page: "Plante",
    stage: 6,
    fields: [line("name"), choice("location"), text("notes")],
    adds: ["notes"],
  },
  {
    page: "Potager",
    stage: 6,
    fields: [line("name"), line("variety"), line("location"), text("notes")],
    adds: ["variety", "location", "notes"],
  },
  {
    page: "Séance (modèle)",
    stage: 6,
    fields: [line("title"), lines("exercises")],
    adds: [],
  },
  {
    page: "Entraînement terminé",
    stage: 6,
    fields: [line("title"), text("dayNote:{exercise}")],
    adds: [],
  },
  { page: "Entraînement en cours", stage: 6, fields: [line("title")], adds: [] },
  { page: "Objectif de lecture", stage: 6, fields: [number("target")], adds: [] },
];

export const builtPages = TABLE.filter(({ stage }) => stage <= STAGE_BUILT);
