import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UndoPlan } from "@/application/direct-edit/types";
import type { LinkCandidate } from "@/application/links/link-search";
import type {
  EntityRef,
  LinkedEntry,
  LinkedGroup,
  LinkedKind,
} from "@/application/links/link-view";
import type { LinkPickerProps } from "@/components/links/link-picker";
import { createDirectLinkPicks, linkEdit, pickable } from "@/components/links/direct-links";
import { LinkedSection, type LinkedSectionProps } from "@/components/links/linked-section";

import { editWorld } from "../direct-edit/fixtures";

const page = vi.hoisted(() => ({
  groups: [] as unknown[],
  picker: null as unknown,
  scoped: 0,
}));

vi.mock("@/composition/client", () => ({ getClientLinks: async () => ({}) }));
vi.mock("@/components/memories/souvenir-sheet", () => ({ SouvenirSheet: () => null }));
vi.mock("@/components/links/use-linked", () => ({
  useLinked: () => ({
    groups: page.groups,
    actions: {},
    projectActions: { setProjectItems() {} },
    peopleActions: {},
  }),
}));
vi.mock("@/components/links/link-picker", () => ({
  LinkPicker: (props: unknown) => {
    page.picker = props;
    return null;
  },
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  useDirectEdit: () => {
    page.scoped += 1;
    return { apply: async () => null, show() {}, save: async () => true };
  },
}));

/** 028 T2855: « Liés » on a page edited in place. Plain links only, saved pick by pick. */

const summary = (title: string) => ({ title, date: null, excerpt: null, itemType: null });
const candidate = (kind: LinkedKind, id: string): LinkCandidate => ({
  ref: { kind, id },
  summary: summary(id),
});
const entry = (kind: LinkedKind, id: string, more: Partial<LinkedEntry> = {}): LinkedEntry => ({
  ref: { kind, id },
  direction: kind === "person" || kind === "place" ? "outgoing" : "incoming",
  summary: summary(id),
  ...more,
});
const people = (...entries: LinkedEntry[]): LinkedGroup => ({ kind: "person", entries });
const names = (selection: readonly { ref: EntityRef }[]) => selection.map(({ ref }) => ref.id);
const BOOK: EntityRef = { kind: "item", id: "b1" };

const camille = entry("person", "camille", { role: "recommended_by" });
const alex = entry("person", "alex", { role: "loaned_to", since: "2026-12-20" });
const lea = entry("person", "lea", { role: "linked" });

describe("who the picker holds", () => {
  it("starts with the plain links, and never offers who has a role", () => {
    const { selection, named } = pickable(BOOK, [
      { kind: "souvenir", entries: [entry("souvenir", "diner")] },
      { kind: "code_project", entries: [entry("code_project", "carnet")] },
      people(camille, lea, alex),
      { kind: "place", entries: [entry("place", "lac")] },
    ]);
    expect(names(selection)).toEqual(["diner", "carnet", "lea", "lac"]);
    expect(named).toEqual([camille.ref, alex.ref]);
  });

  it("keeps the plain link of someone who also has a role: it can be let go", () => {
    const both = entry("person", "camille", { role: "linked" });
    const { selection, named } = pickable(BOOK, [people(camille, both)]);
    expect(names(selection)).toEqual(["camille"]);
    expect(named).toEqual([]);
  });

  it("holds the items of a project, a deleted one included", () => {
    const gone = entry("item", "gone", { direction: "outgoing", summary: null });
    const { selection } = pickable({ kind: "code_project", id: "p1" }, [
      { kind: "item", entries: [entry("item", "b1", { direction: "outgoing" }), gone] },
    ]);
    expect(names(selection)).toEqual(["b1", "gone"]);
  });
});

describe("what a pick writes", () => {
  async function setup() {
    const world = editWorld();
    const { items, people, places, souvenirs, projects, edits } = world;
    const [camille, alex, lea] = await Promise.all(
      ["Camille", "Alex", "Léa"].map((name) => people.findOrCreate(name)),
    );
    const lake = await places.findOrCreate("Lac");
    const created = await items.createItem("book", "L'Anomalie");
    const book = await items.updateItem(created.id, {
      recommendedByPersonId: camille!.id,
      loanedToPersonId: alex!.id,
      loanedAt: "2026-12-20",
      links: [{ kind: "place", id: lake.id }],
    });
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    const project = await projects.createProject({ name: "Carnet" });
    const show = vi.fn<(undo: UndoPlan) => void>();
    const target: EntityRef = { kind: "item", id: book.id };
    const apply = vi.fn(async (edit: Parameters<typeof edits.apply>[0]) => {
      return (await edits.apply(edit))?.undo ?? null;
    });
    const picks = createDirectLinkPicks({ target, apply, show });
    const start = [candidate("place", lake.id)];
    picks.opened(start);
    return { ...world, book, target, lea: lea!, lake, dinner, project, show, picks, start, apply };
  }

  it("the links alone: the roles, the loan and its day stay as they are", async () => {
    const { items, book, lea, lake, picks, start, show } = await setup();
    await picks.pick([...start, candidate("person", lea.id)], null);
    await picks.pick([candidate("person", lea.id)], null);

    const after = await items.getItem(book.id);
    expect(after).toEqual({
      ...book,
      links: [{ kind: "person", id: lea.id }],
      fieldsUpdatedAt: { ...book.fieldsUpdatedAt, links: after!.fieldsUpdatedAt.links },
    });
    expect(show).not.toHaveBeenCalled();
    picks.closed();
    expect(show).toHaveBeenCalledTimes(1);
    expect(show.mock.calls[0]![0]).toEqual([
      {
        kind: "fields",
        owner: { kind: "item", id: book.id },
        values: { links: [{ kind: "place", id: lake.id }] },
      },
    ]);
  });

  it("a souvenir and a project hold their own link; one « Annuler » for all of it", async () => {
    const world = await setup();
    const { items, souvenirs, projects, edits, book, dinner, project, picks, start, show } = world;
    const all = [...start, candidate("souvenir", dinner.id), candidate("code_project", project.id)];
    await picks.pick(all.slice(0, 2), null);
    await picks.pick(all, null);
    await picks.pick(all.slice(1), null);
    const link = { kind: "item", id: book.id };
    expect((await souvenirs.getSouvenir(dinner.id))!.links).toEqual([link]);
    expect((await projects.getProject(project.id))!.links).toEqual([link]);
    expect((await items.getItem(book.id))!.links).toBeNull();

    picks.closed();
    await edits.undo(show.mock.calls[0]![0]);
    expect((await souvenirs.getSouvenir(dinner.id))!.links).toEqual([]);
    expect((await projects.getProject(project.id))!.links).toEqual([]);
    expect((await items.getItem(book.id))!.links).toEqual(book.links);
  });

  it("« Annuler » takes away the person this sheet created", async () => {
    const { people, edits, picks, start, show } = await setup();
    const tom = await people.findOrCreate("Tom");
    const chip = candidate("person", tom.id);
    await picks.pick([...start, chip], chip);
    picks.closed();
    await edits.undo(show.mock.calls[0]![0]);
    expect((await people.list()).map(({ name }) => name)).not.toContain("Tom");
  });

  it("says nothing when the links end as they were, and starts again next time", async () => {
    const { lea, picks, start, show } = await setup();
    picks.closed();
    await picks.pick([...start, candidate("person", lea.id)], null);
    await picks.pick(start, null);
    picks.closed();
    expect(show).not.toHaveBeenCalled();
    picks.opened(start);
    await picks.pick([], null);
    picks.closed();
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("keeps a link that came meanwhile, and a pick that fails isn't counted", async () => {
    const { items, book, lea, lake, target, edits, picks, start, apply, show } = await setup();
    apply.mockRejectedValueOnce(new Error("no room"));
    await expect(picks.pick([...start, candidate("person", lea.id)], null)).rejects.toThrow();
    picks.closed();
    expect(show).not.toHaveBeenCalled();

    await edits.apply(linkEdit(target, { kind: "person", id: lea.id }, true));
    await picks.pick([], null);
    expect((await items.getItem(book.id))!.links).toEqual([{ kind: "person", id: lea.id }]);
    expect(lake.id).not.toBe(lea.id);
  });
});

describe("what a pick writes from a person's or a place's page (017)", () => {
  it("links simply, takes every role away, and « Annuler » gives all of it back", async () => {
    const { items, people, souvenirs, edits } = editWorld();
    const lea = await people.create({ name: "Léa" });
    const tom = await people.create({ name: "Tom" });
    const lent = await items.createItem("book", "L'Anomalie", {
      recommendedByPersonId: lea.id,
      loanedToPersonId: lea.id,
      loanedAt: "2026-12-20",
      links: [{ kind: "person", id: tom.id }],
    });
    const film = await items.createItem("movie", "Playtime");
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    const show = vi.fn<(undo: UndoPlan) => void>();
    const picks = createDirectLinkPicks({
      target: { kind: "person", id: lea.id },
      apply: async (edit) => (await edits.apply(edit))?.undo ?? null,
      show,
    });
    const read = async () => [
      await items.getItem(lent.id),
      await items.getItem(film.id),
      await souvenirs.getSouvenir(dinner.id),
    ];
    const link = { kind: "person" as const, id: lea.id };
    picks.opened([candidate("item", lent.id)]);

    // Someone who has a role there already isn't linked twice.
    expect(
      await edits.apply(
        linkEdit({ kind: "person", id: lea.id }, { kind: "item", id: lent.id }, true),
      ),
    ).toBeNull();

    await picks.pick([candidate("item", lent.id), candidate("souvenir", dinner.id)], null);
    await picks.pick([candidate("souvenir", dinner.id), candidate("item", film.id)], null);
    expect(await read()).toMatchObject([
      {
        recommendedByPersonId: null,
        loanedToPersonId: null,
        loanedAt: null,
        links: [{ kind: "person", id: tom.id }],
      },
      { links: [link] },
      { links: [link] },
    ]);

    picks.closed();
    expect(show).toHaveBeenCalledTimes(1);
    await edits.undo(show.mock.calls[0]![0]);
    expect(await read()).toMatchObject([
      {
        recommendedByPersonId: lea.id,
        loanedToPersonId: lea.id,
        loanedAt: "2026-12-20",
        links: [{ kind: "person", id: tom.id }],
      },
      { links: null },
      { links: [] },
    ]);
  });
});

describe("the card", () => {
  const render = (props: Partial<LinkedSectionProps> = {}) =>
    renderToStaticMarkup(
      createElement(LinkedSection as FunctionComponent<LinkedSectionProps>, {
        target: BOOK,
        itemType: "book",
        ...props,
      }),
    );
  const picker = () => page.picker as LinkPickerProps;
  const deleted = (of: LinkedEntry): LinkedEntry => ({
    ...of,
    summary: { ...of.summary!, deleted: true },
  });
  const removable = (html: string) =>
    [...html.matchAll(/aria-label="Retirer ([^"]*)"/gu)].map(([, name]) => name);

  beforeEach(() => {
    page.groups = [people(camille, lea, alex)];
    page.scoped = 0;
  });

  const rows = (html: string) =>
    [...html.matchAll(/data-testid="linked-row(?:-missing)?"/gu)].length;

  it("leaves the roles to their own line, and its picker never offers who holds one", () => {
    const html = render({ direct: true });
    expect(html).not.toContain("T&#x27;a conseillé");
    expect(html).not.toContain("Prêté depuis le");
    expect(html).not.toContain("camille");
    expect(rows(html)).toBe(1);
    expect(picker().live).toBeDefined();
    expect(names(picker().initialSelection)).toEqual(["lea"]);
    expect(picker().exclude).toEqual([camille.ref, alex.ref]);
    expect(picker().kinds).toEqual(["souvenir", "code_project", "person", "place"]);
  });

  it("keeps the plain link of someone who also has a role, without the role's words", () => {
    page.groups = [people(camille, entry("person", "camille", { role: "linked" }))];
    const html = render({ direct: true });
    expect(rows(html)).toBe(1);
    expect(html).toContain("camille");
    expect(html).not.toContain("T&#x27;a conseillé");
  });

  it("with roles alone, is the card of a bare book", () => {
    page.groups = [people(camille, alex)];
    const html = render({ direct: true });
    page.groups = [];
    const withoutIds = (markup: string) => markup.replace(/_R_\w*_/gu, "");
    expect(withoutIds(html)).toBe(withoutIds(render({ direct: true })));
    expect(html).toContain("Relier à…");
    expect(html).toContain("Créer un souvenir");
  });

  it("lets go of someone deleted; their role is taken away on its own line", () => {
    page.groups = [people(deleted(camille), deleted(lea), deleted(alex))];
    const html = render({ direct: true });
    expect(removable(html)).toEqual(["lea · supprimé"]);
    expect(rows(html)).toBe(1);
  });

  it("keeps the role of someone this device doesn't know: its own line can't name them", () => {
    page.groups = [people({ ...camille, summary: null }, alex)];
    const html = render({ direct: true });
    expect(rows(html)).toBe(1);
    expect(html).toContain("Élément supprimé");
  });

  it("without `direct`, « Terminé » saves the picks of a project, a gone item included", () => {
    const gone = entry("item", "gone", { direction: "outgoing", summary: null });
    page.groups = [
      { kind: "souvenir", entries: [entry("souvenir", "diner")] },
      { kind: "item", entries: [entry("item", "b1", { direction: "outgoing" }), gone] },
    ];
    const html = render({ target: { kind: "code_project", id: "p1" }, itemType: undefined });
    expect(rows(html)).toBe(3);
    expect(page.scoped).toBe(0);
    expect(picker().live).toBeUndefined();
    expect(picker().onDone).toBeDefined();
    expect(picker().kinds).toEqual(["souvenir", "item"]);
    expect(names(picker().initialSelection)).toEqual(["diner", "b1", "gone"]);
  });

  it("without `direct`, a workout and a plant link souvenirs only", () => {
    page.groups = [{ kind: "souvenir", entries: [entry("souvenir", "diner")] }];
    for (const kind of ["fitness_workout", "plant"] as const) {
      render({ target: { kind, id: "x" }, itemType: undefined });
      expect(picker().kinds).toEqual(["souvenir"]);
      expect(names(picker().initialSelection)).toEqual(["diner"]);
    }
  });
});
