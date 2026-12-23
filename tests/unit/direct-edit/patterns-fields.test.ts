import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyLineChange } from "@/application/direct-edit/line-change";
import type { FieldEdit } from "@/application/direct-edit/types";
import { DirectLines, type DirectLinesProps } from "@/components/direct-edit/direct-lines";
import { DirectLink } from "@/components/direct-edit/direct-link";
import { DirectNumber, type DirectNumberProps } from "@/components/direct-edit/direct-number";
import { DirectPair } from "@/components/direct-edit/direct-pair";
import { DirectTags } from "@/components/direct-edit/direct-tags";
import { PersonSheetBody } from "@/components/direct-edit/person-sheet";
import { createByName, personOptions } from "@/components/direct-edit/person-sheet-logic";
import {
  joinParts,
  numberText,
  openLine,
  lineField,
  pastedLines,
  saidOf,
  splitParts,
  stepFrom,
  suggestedTags,
  withoutTag,
  withTag,
} from "@/components/direct-edit/typed-field-logic";
import type { Person } from "@/domain/person";

import { editWorld } from "./fixtures";

const scope = vi.hoisted(() => ({ openField: null as string | null }));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getPeoplePlacesUseCases: async () => ({}),
  getUnfinishedTexts: () => ({ keep() {}, flush() {}, forget() {} }),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  useDirectEdit: () => ({
    owner: { kind: "item", id: "i1" },
    openField: scope.openField,
    open() {},
    shut() {},
  }),
  useFieldTools: () => ({ resumed: undefined, applyEdit: async () => null, tell() {} }),
}));

/** 028 T2827: a person, a number, two fields together, tags, a web link, lines. */

const EDIT: FieldEdit = { owner: { kind: "item", id: "i1" }, change: () => ({}) };
const render = <P extends object>(component: FunctionComponent<P>, props: P) =>
  renderToStaticMarkup(createElement(component, props));
/** The words of each element carrying this test id. */
const wordsOf = (html: string, testId: string) =>
  [...html.matchAll(new RegExp(`data-testid="${testId}"[^>]*>(.*?)</button>`, "gu"))].map(
    ([, inside]) =>
      inside!.replace(/<svg.*?<\/svg>|<[^>]*aria-hidden[^>]*>[^<]*<\/span>|<[^>]*>/gu, ""),
  );
const inputs = (html: string) => html.match(/<(?:input|textarea)[^>]*>/gu) ?? [];

beforeEach(() => {
  scope.openField = null;
});

const person = (name: string): Person => ({
  id: name,
  name,
  note: null,
  mergedIntoId: null,
  createdAt: "2026-12-22T10:00:00.000Z",
  deletedAt: null,
  fieldsUpdatedAt: {},
});
const PEOPLE = [person("Léa"), person("Camille"), person("Alex")];

describe("PersonSheet", () => {
  const body = (props: { query?: string; personId?: string | null; onRemove?: () => void }) =>
    render(PersonSheetBody, {
      title: "Prêté à",
      people: PEOPLE,
      loaded: true,
      personId: null,
      query: "",
      failed: false,
      onQuery() {},
      onPick() {},
      onCreate() {},
      ...props,
    });

  it("lists the names at once, in French order", () => {
    expect(wordsOf(body({}), "person-sheet-option")).toEqual(["Alex", "Camille", "Léa"]);
    expect(body({})).not.toContain("person-sheet-create");
  });

  it("searches without accents, and offers a new person last", () => {
    const html = body({ query: "ea" });
    expect(wordsOf(html, "person-sheet-option")).toEqual(["Léa"]);
    expect(wordsOf(html, "person-sheet-create")).toEqual(["Nouvelle personne « ea »"]);
    expect(html.indexOf("person-sheet-create")).toBeGreaterThan(
      html.lastIndexOf("person-sheet-option"),
    );
  });

  it("offers no new person for a name that exists", () => {
    expect(personOptions(PEOPLE, "  lea ").create).toBeNull();
    expect(personOptions(PEOPLE, "   ").create).toBeNull();
  });

  it("offers « Retirer » only when there is someone", () => {
    expect(body({ onRemove() {} })).not.toContain("person-sheet-remove");
    expect(body({ onRemove() {}, personId: "Léa" })).toContain("person-sheet-remove");
  });

  it("typing calls nothing but the search: only a tap creates (FR-014)", () => {
    const calls: string[] = [];
    const view = PersonSheetBody;
    const html = render(view, {
      title: "Conseillé par",
      people: PEOPLE,
      loaded: true,
      personId: null,
      query: "Cam",
      failed: false,
      onQuery: () => calls.push("query"),
      onPick: () => calls.push("pick"),
      onCreate: () => calls.push("create"),
    });
    expect(calls).toEqual([]);
    // Nothing to submit: Return in the search does nothing either.
    expect(html).not.toContain("<form");
    expect(html).not.toContain('type="submit"');
  });

  it("creates on the tap, and says whether that person is new", async () => {
    const { people } = editWorld();
    const camille = await createByName(people, "Camille");
    expect(camille.created).toBe(true);
    expect(await people.list()).toHaveLength(1);
    // The list wasn't read yet when the name was tapped: she existed, « Annuler » must keep her.
    expect(await createByName(people, "camille")).toEqual({ id: camille.id, created: false });
  });
});

const parsePage = (text: string) => {
  if (text.trim() === "") return null;
  const page = Number(text.replace(",", "."));
  return Number.isInteger(page) && page >= 0 && page <= 327
    ? page
    : { error: "Une page entre 0 et 327." };
};
const PAGE: DirectNumberProps = {
  field: "page",
  name: "la page",
  value: 212,
  read: (value) => `p. ${value} sur 327`,
  parse: parsePage,
  onCommit: async () => undefined,
  step: { less: 211, more: 213, lessLabel: "Une page de moins", moreLabel: "Une page de plus" },
};

describe("DirectNumber", () => {
  it("reads as a text with its unit, and one button names it", () => {
    const html = render(DirectNumber, PAGE);
    expect(html).toContain('data-field="page" data-pattern="number"');
    expect(html).toContain("p. 212 sur 327</span>");
    expect(html).toContain("Modifier la page : p. 212 sur 327");
    expect(inputs(html)).toEqual([]);
  });

  it("opens on the number alone, between − and +", () => {
    scope.openField = "page";
    const html = render(DirectNumber, PAGE);
    expect(inputs(html)).toHaveLength(1);
    expect(inputs(html)[0]).toContain('value="212"');
    expect(inputs(html)[0]).toContain('aria-label="Page"');
    expect(html.indexOf("Une page de moins")).toBeLessThan(html.indexOf("<input"));
  });

  it("shows nothing without a number: its « + » opens it", () => {
    expect(render(DirectNumber, { ...PAGE, value: null })).toBe("");
  });

  it("steps from the stored number, then from the one on screen", () => {
    const step = { less: 211, more: 213 };
    expect(stepFrom(212, 212, step, "more", parsePage)).toBe(213);
    expect(stepFrom(100, 212, step, "more", parsePage)).toBe(101);
    expect(stepFrom(100, 212, step, "less", parsePage)).toBe(99);
    // Two quick taps, the first not read back yet.
    expect(stepFrom(213, 212, step, "more", parsePage)).toBe(214);
    expect(stepFrom(null, null, { less: null, more: 1 }, "more", parsePage)).toBe(1);
  });

  it("never steps out of range", () => {
    expect(stepFrom(327, 212, { less: 211, more: 213 }, "more", parsePage)).toBeNull();
    expect(stepFrom(0, 212, { less: 211, more: 213 }, "less", parsePage)).toBeNull();
    expect(stepFrom(327, 327, { less: 326, more: null }, "more", parsePage)).toBeNull();
  });

  it("shows a decimal with a comma", () => {
    expect(numberText(7.5)).toBe("7,5");
    expect(numberText(null)).toBe("");
  });
});

describe("DirectPair", () => {
  const pair = (first: string, second: string) =>
    render(DirectPair, {
      field: "series",
      name: "la série",
      first: { value: first, name: "la série", suggestions: ["Dune"] },
      second: { value: second, name: "le tome", inputMode: "numeric" },
      children: "Dune · tome 1",
      edit: () => EDIT,
      messages: { changed: "Série modifiée" },
    });

  it("reads as one text, and opens side by side in one box", () => {
    expect(pair("Dune", "1")).toMatch(/data-pattern="pair".*Dune · tome 1.*Modifier la série/u);
    scope.openField = "series";
    const html = pair("Dune", "1");
    const [first, second] = inputs(html);
    expect(first).toContain('value="Dune"');
    expect(first).toContain('aria-label="Série"');
    expect(second).toContain('value="1"');
    expect(second).toContain('inputMode="numeric"');
    expect(html).toContain('<option value="Dune">');
  });

  it("shows nothing while both are empty", () => {
    expect(pair("", "")).toBe("");
  });

  it("keeps both texts in one, exactly", () => {
    expect(splitParts(joinParts([" Dune ", ""]), 2)).toEqual([" Dune ", ""]);
    expect(splitParts(joinParts(["", "1"]), 2)).toEqual(["", "1"]);
    expect(splitParts("", 2)).toEqual(["", ""]);
  });

  it("names what happened", () => {
    const messages = { changed: "modifiée", added: "ajoutée", removed: "retirée" };
    expect(saidOf(messages, ["", ""], ["Dune", ""])).toBe("ajoutée");
    expect(saidOf(messages, ["Dune", ""], ["Dune", "1"])).toBe("modifiée");
    expect(saidOf(messages, ["Dune", "1"], [" ", ""])).toBe("retirée");
    expect(saidOf({ changed: "modifiée" }, ["Dune", "1"], ["", ""])).toBe("modifiée");
  });
});

describe("DirectTags", () => {
  const tags = (held: string[]) =>
    render(DirectTags, {
      field: "tags",
      name: "les tags",
      tags: held,
      suggestions: ["SF", "roman", "avion"],
      edit: () => EDIT,
      messages: { changed: "Tags modifiés" },
    });

  it("reads as chips, and opens with « × » and suggestions", () => {
    const read = tags(["SF", "à relire"]);
    expect(read).toContain("Modifier les tags : SF, à relire");
    expect(read).not.toContain("edit-tag-remove");
    scope.openField = "tags";
    const html = tags(["SF", "à relire"]);
    expect(html).toContain('aria-label="Retirer le tag à relire"');
    expect(wordsOf(html, "edit-tag-suggestion")).toEqual(["roman", "avion"]);
    expect(inputs(html)).toHaveLength(1);
  });

  it("shows nothing without a tag", () => {
    expect(tags([])).toBe("");
  });

  it("adds a tag to the ones held now, once", () => {
    expect(withTag(["SF"], " roman ")).toEqual(["SF", "roman"]);
    expect(withTag(["SF"], "sf")).toEqual(["SF"]);
    expect(withTag(["SF"], "  ")).toEqual(["SF"]);
    expect(withoutTag(["SF", "roman"], "SF")).toEqual(["roman"]);
  });

  it("suggests what is typed, never a tag already there", () => {
    expect(suggestedTags(["SF", "roman", "avion"], ["sf"], "")).toEqual(["roman", "avion"]);
    expect(suggestedTags(["SF", "roman", "avion"], [], "RO")).toEqual(["roman"]);
  });
});

describe("DirectLink", () => {
  const link = (url: string | null) =>
    render(DirectLink, {
      field: "link",
      name: "le lien",
      url,
      children: createElement("a", { href: url ?? undefined }, "Ouvrir"),
      edit: () => EDIT,
      check: () => null,
      messages: { changed: "Lien modifié", added: "Lien ajouté", removed: "Lien retiré" },
    });

  it("opens by itself; « Changer » edits it", () => {
    const html = link("https://muni.fr");
    expect(html).toContain('<a href="https://muni.fr">Ouvrir</a>');
    expect(html).toMatch(/data-testid="edit-change".*Changer<span class="sr-only"> le lien/u);
    scope.openField = "link";
    expect(inputs(link("https://muni.fr"))[0]).toContain('value="https://muni.fr"');
  });

  it("shows nothing without a link", () => {
    expect(link(null)).toBe("");
  });
});

describe("applyLineChange", () => {
  const lines = ["farine", "sel", "eau"];

  it("changes, adds and removes a line", () => {
    expect(applyLineChange(lines, { at: 1, was: "sel", next: "sel fin" })).toEqual([
      "farine",
      "sel fin",
      "eau",
    ]);
    expect(applyLineChange(lines, { at: 1, was: null, next: "levure" })).toEqual([
      "farine",
      "levure",
      "sel",
      "eau",
    ]);
    expect(applyLineChange(lines, { at: 1, was: "sel", next: null })).toEqual(["farine", "eau"]);
    expect(applyLineChange(lines, { at: 3, was: null, next: null })).toEqual(lines);
  });

  it("finds the line where a sync moved it, the nearest of two alike", () => {
    const moved = ["sucre", ...lines, "sel"];
    expect(applyLineChange(moved, { at: 1, was: "sel", next: "sel fin" })).toEqual([
      "sucre",
      "farine",
      "sel fin",
      "eau",
      "sel",
    ]);
    const objects = [{ q: "1", n: "œuf" }];
    expect(
      applyLineChange(objects, { at: 0, was: { q: "1", n: "œuf" }, next: { q: "2", n: "œufs" } }),
    ).toEqual([{ q: "2", n: "œufs" }]);
  });

  it("puts back at its place a line that disappeared", () => {
    expect(applyLineChange(["farine", "eau"], { at: 1, was: "sel", next: "sel fin" })).toEqual([
      "farine",
      "sel fin",
      "eau",
    ]);
    expect(applyLineChange([], { at: 4, was: "sel", next: "sel fin" })).toEqual(["sel fin"]);
    expect(applyLineChange(["farine"], { at: 1, was: "sel", next: null })).toEqual(["farine"]);
  });

  it("puts several pasted lines at the place of one", () => {
    const more = ["b", "c"];
    expect(applyLineChange(lines, { at: 1, was: null, next: "a", more })).toEqual([
      "farine",
      "a",
      "b",
      "c",
      "sel",
      "eau",
    ]);
    expect(applyLineChange(lines, { at: 1, was: "sel", next: "a", more })).toEqual([
      "farine",
      "a",
      "b",
      "c",
      "eau",
    ]);
  });

  it("leaves the list it was given alone", () => {
    applyLineChange(lines, { at: 0, was: "farine", next: null });
    expect(lines).toEqual(["farine", "sel", "eau"]);
  });
});

describe("pastedLines", () => {
  const read = (line: string) => ["", line];
  const at = (texts: string[], column: number, from: number, to = from) => ({
    texts,
    column,
    from,
    to,
  });

  it("leaves one line to the field, spaces and empty lines aside", () => {
    expect(pastedLines("farine", at(["", ""], 1, 0), read)).toBeNull();
    expect(pastedLines("farine\n\n", at(["", ""], 1, 0), read)).toBeNull();
  });

  it("makes a line of each in an empty one", () => {
    expect(pastedLines("farine\r\n\n  sel \n", at(["", ""], 0, 0), read)).toEqual([
      ["", "farine"],
      ["", "sel"],
    ]);
  });

  it("goes on from the cursor in a line that has words, and gives the end to the last", () => {
    expect(pastedLines("de blé\nsel\neau", at(["250 g", "farine tiède"], 1, 7), read)).toEqual([
      ["250 g", "farine de blé"],
      ["", "sel"],
      ["", "eautiède"],
    ]);
    expect(pastedLines("a\nb", at(["mots"], 0, 0, 4), (line) => [line])).toEqual([["a"], ["b"]]);
  });
});

describe("DirectLines", () => {
  type Line = { quantity: string; name: string };
  const LINES: DirectLinesProps<Line> = {
    field: "ingredients",
    name: "les ingrédients",
    lines: [
      { quantity: "200 g", name: "farine" },
      { quantity: "", name: "sel" },
    ],
    ordered: false,
    columns: [
      { name: "la quantité", text: (line) => line.quantity, lines: "one" },
      { name: "l'ingrédient", text: (line) => line.name, lines: "one" },
    ],
    build: ([quantity = "", name = ""]) => (name === "" ? null : { quantity, name }),
    edit: () => EDIT,
    addLabel: "Ajouter un ingrédient",
    messages: { changed: "modifié", added: "ajouté", removed: "retiré" },
  };
  const lines = () => render(DirectLines<Line>, LINES);

  it("reads as a list with one button to add", () => {
    const html = lines();
    expect(html).toContain('data-field="ingredients" data-pattern="lines"');
    expect(html).toContain("Modifier 200 g farine");
    expect(html).toContain("Ajouter un ingrédient");
    expect(inputs(html)).toEqual([]);
  });

  it("opens the touched line only", () => {
    scope.openField = "ingredients:1";
    const html = lines();
    expect(inputs(html)).toHaveLength(2);
    expect(html).toContain("200 g");
    expect(html).toMatch(/data-pattern="lines" data-open/u);
  });

  it("opens a new line below the one Return saved", () => {
    scope.openField = lineField("ingredients", 1, true);
    const html = lines();
    expect(inputs(html)).toHaveLength(2);
    expect(html.indexOf("farine")).toBeLessThan(html.indexOf("<input"));
    expect(html.lastIndexOf("<input")).toBeLessThan(html.indexOf(">sel<"));
  });

  it("numbers its lines, names them short, and opens a long one in a text that wraps", () => {
    const steps: DirectLinesProps<string> = {
      field: "steps",
      name: "les étapes",
      lines: ["Mélanger", "Cuire"],
      ordered: true,
      columns: [{ name: "l'étape", text: (step) => step, lines: "many", returns: "next" }],
      build: ([step = ""]) => step || null,
      edit: () => EDIT,
      lineName: (at) => `l'étape ${at + 1}`,
      addLabel: "Ajouter une étape",
      messages: { changed: "modifiée", added: "ajoutée", removed: "retirée" },
    };
    expect(render(DirectLines<string>, steps)).toMatch(/<ol.*Modifier l&#x27;étape 2/u);
    scope.openField = "steps:1";
    expect(inputs(render(DirectLines<string>, steps))[0]).toMatch(
      /<textarea.*enterKeyHint="next"/u,
    );
  });

  it("shows what goes with a line under it, and what moves it only while it is read", () => {
    const own: DirectLinesProps<Line> = {
      ...LINES,
      beside: (line, at) => `[beside ${at} ${line.name}]`,
      under: (line, at, { open }) => `[under ${at} ${line.name} ${open ? "open" : "read"}]`,
    };
    const read = render(DirectLines<Line>, own);
    expect(read).toContain("[beside 0 farine]");
    expect(read).toContain("[under 1 sel read]");
    scope.openField = "ingredients:1";
    const edited = render(DirectLines<Line>, own);
    expect(edited).toContain("[beside 0 farine]");
    expect(edited).not.toContain("[beside 1 sel]");
    expect(edited).toContain("[under 1 sel open]");
    scope.openField = lineField("ingredients", 2, true);
    expect(render(DirectLines<Line>, own)).not.toContain("[under 2");
  });

  it("knows its open line from another list's", () => {
    expect(openLine("steps", "steps:3")).toEqual({ at: 3, added: false });
    expect(openLine("steps", "steps:new:4")).toEqual({ at: 4, added: true });
    expect(openLine("steps", "ingredients:3")).toBeNull();
    expect(openLine("steps", null)).toBeNull();
  });
});
