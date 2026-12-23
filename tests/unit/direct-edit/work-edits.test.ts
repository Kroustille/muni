import { beforeEach, describe, expect, it } from "vitest";

import type { FieldEdit, UndoPlan } from "@/application/direct-edit/types";
import { mergeUndo } from "@/application/direct-edit/undo-plan";
import {
  finishDateEdit,
  itemEdit,
  linkEditions,
  loanEdit,
  loanReturnEdit,
  recommenderEdit,
  sagaEdit,
  seriesEdit,
  statusEdit,
  unlinkEdition,
} from "@/application/direct-edit/work-edits";
import type { CreateItemExtra } from "@/application/items";
import { statusChangePatch } from "@/application/lists/list-view";
import { datedFinishDay } from "@/application/shared/finish-day";
import { updateItem, type Item, type ItemPatch, type ItemStatus } from "@/domain/item";
import type { FinishDateChoice } from "@/domain/item-finish";

import { makeItem } from "../../helpers/item-repository.contract";
import { editWorld, TODAY } from "./fixtures";

type World = ReturnType<typeof editWorld>;
let world: World;
beforeEach(() => {
  world = editWorld();
});

const read = async (from: World, id: string): Promise<Item> => (await from.items.getItem(id))!;

function editOf(edit: FieldEdit | { error: string }): FieldEdit {
  if ("error" in edit) throw new Error(edit.error);
  return edit;
}

const live = async (id: string) =>
  (await world.readingDays.listByBook(id))
    .filter((day) => day.deletedAt === null)
    .map((day) => [day.readOn, day.page]);

/**
 * What « Modifier » then « Enregistrer » stored for the same change, field by field: checked against
 * the form itself before it went (T2859).
 */
describe("the row the form stored (SC-010)", () => {
  type Case = {
    name: string;
    type: "book" | "movie";
    extra?: CreateItemExtra;
    direct(id: string, person: string): FieldEdit | { error: string };
    stores(person: string): ItemPatch;
  };
  const status = (
    type: Case["type"],
    from: ItemStatus,
    to: ItemStatus,
    extra: CreateItemExtra,
    stores: ItemPatch,
  ): Case => ({
    name: `${type}: ${from} → ${to} ${Object.keys(extra).join(" ")}`,
    type,
    extra: { status: from, ...extra },
    direct: (id) => statusEdit(id, to, TODAY),
    stores: () => stores,
  });
  const finish = (
    type: Case["type"],
    choice: FinishDateChoice,
    extra: CreateItemExtra,
    stores: ItemPatch,
  ): Case => ({
    name: `« Terminé quand ? » on a ${type}: ${choice.kind}`,
    type,
    extra,
    direct: (id) => finishDateEdit(id, choice, TODAY),
    stores: () => stores,
  });

  const READ_2019: CreateItemExtra = { status: "read", finishedOn: "2019-03-12" };
  const SEEN: CreateItemExtra = { status: "watched", mediaKind: "film" };

  const cases: Case[] = [
    status("book", "to_read", "reading", {}, { status: "reading" }),
    status(
      "book",
      "to_read",
      "read",
      {},
      { status: "read", finishedOn: TODAY, finishDateUnknown: false },
    ),
    status("book", "reading", "paused", { pagesRead: 212, pageCount: 300 }, { status: "paused" }),
    status(
      "book",
      "reading",
      "read",
      { pagesRead: 212, pageCount: 300 },
      { status: "read", pagesRead: null, finishedOn: TODAY, finishDateUnknown: false },
    ),
    status("book", "paused", "to_read", { pagesRead: 212 }, { status: "to_read", pagesRead: null }),
    // The stars stay with the book, whatever its status.
    status(
      "book",
      "read",
      "reading",
      { finishedOn: "2019-03-12", rating: 4 },
      { status: "reading", finishedOn: null },
    ),
    status(
      "book",
      "read",
      "to_read",
      { finishDateUnknown: true },
      { status: "to_read", finishDateUnknown: false },
    ),
    status("book", "read", "read", { finishedOn: "2019-03-12" }, {}),
    status(
      "movie",
      "to_watch",
      "watched",
      { mediaKind: "film" },
      { status: "watched", watchedAt: TODAY, finishDateUnknown: false },
    ),
    status(
      "movie",
      "watched",
      "paused",
      { mediaKind: "film", watchedAt: "2020-01-02", rating: 3 },
      { status: "paused", watchedAt: null },
    ),
    status(
      "movie",
      "watched",
      "to_watch",
      { mediaKind: "film", finishDateUnknown: true },
      { status: "to_watch", finishDateUnknown: false },
    ),
    status("movie", "watched", "watched", { mediaKind: "film", finishDateUnknown: true }, {}),
    status(
      "movie",
      "in_progress",
      "watched",
      { mediaKind: "series" },
      { status: "watched", watchedAt: TODAY, finishDateUnknown: false },
    ),
    finish("book", { kind: "today" }, READ_2019, { finishedOn: TODAY }),
    finish("book", { kind: "date", date: "2020-05-06" }, READ_2019, { finishedOn: "2020-05-06" }),
    finish("book", { kind: "unknown" }, READ_2019, { finishedOn: null, finishDateUnknown: true }),
    // Seen before the question existed: only an answer dates it.
    finish("movie", { kind: "today" }, SEEN, { watchedAt: TODAY }),
    finish("movie", { kind: "unknown" }, SEEN, { finishDateUnknown: true }),
    {
      name: "a loan, from today",
      type: "book",
      direct: (id, person) => loanEdit(id, person, TODAY),
      stores: (person) => ({ loanedToPersonId: person, loanedAt: TODAY }),
    },
    {
      name: "a loan over the text from before people, since a day",
      type: "book",
      extra: { loanedTo: "Paul", loanedAt: "2026-01-02" },
      direct: (id, person) => loanEdit(id, person, "2026-11-30"),
      stores: (person) => ({
        loanedToPersonId: person,
        loanedTo: null,
        loanedAt: "2026-11-30",
      }),
    },
    {
      name: "« Marquer comme rendu »",
      type: "book",
      extra: { loanedTo: "Paul", loanedAt: "2026-01-02" },
      direct: loanReturnEdit,
      stores: () => ({ loanedTo: null, loanedAt: null }),
    },
    {
      name: "« Conseillé par » a book",
      type: "book",
      extra: { recommendedBy: "Paul" },
      direct: recommenderEdit,
      stores: (person) => ({ recommendedByPersonId: person, recommendedBy: null }),
    },
    {
      name: "« Conseillé par » a film, then nobody",
      type: "movie",
      extra: { recommendedBy: "Paul" },
      direct: (id) => recommenderEdit(id, null),
      stores: () => ({ recommendedBy: null }),
    },
    {
      name: "a série and its tome",
      type: "book",
      direct: (id) => seriesEdit(id, " Fondation ", " 1.5 "),
      stores: () => ({ seriesName: "Fondation", seriesPosition: 1.5 }),
    },
    {
      name: "a tome taken away",
      type: "book",
      extra: { seriesName: "Fondation", seriesPosition: 2 },
      direct: (id) => seriesEdit(id, "Fondation", ""),
      stores: () => ({ seriesPosition: null }),
    },
    {
      name: "a saga and its order",
      type: "movie",
      extra: { franchiseName: "Alien", franchiseOrder: 1 },
      direct: (id) => sagaEdit(id, "Aliens", "2"),
      stores: () => ({ franchiseName: "Aliens", franchiseOrder: 2 }),
    },
    {
      name: "a saga taken away",
      type: "movie",
      extra: { franchiseName: "Alien", franchiseOrder: 1 },
      direct: (id) => sagaEdit(id, "", ""),
      stores: () => ({ franchiseName: null, franchiseOrder: null }),
    },
  ];

  it.each(cases)("$name", async ({ type, extra, direct, stores }) => {
    // Two devices that did the same things: same ids, same clock.
    const [form, page] = await Promise.all(
      [editWorld(), editWorld()].map(async (from) => {
        const lea = await from.people.create({ name: "Léa" });
        const item = await from.items.createItem(type, "Titre", extra);
        return { from, item, lea };
      }),
    );
    expect(page!.item).toEqual(form!.item);
    const { id } = page!.item;
    await form!.from.items.updateItem(id, stores(form!.lea.id));
    await page!.from.edits.apply(editOf(direct(id, page!.lea.id)));

    // Stamps included: every reader dates things by them.
    expect(await read(page!.from, id)).toEqual(await read(form!.from, id));
    expect(await page!.from.readingDays.listByBook(id)).toEqual(
      await form!.from.readingDays.listByBook(id),
    );
  });
});

describe("the status", () => {
  it("« Lu » from « En cours » p. 212, undone: status, page, finish day, no reading day", async () => {
    const { items, edits, quiet } = world;
    const book = await items.createItem("book", "La Peste", { status: "reading", pagesRead: 212 });
    const days = await live(book.id);
    const applied = await edits.apply(statusEdit(book.id, "read", TODAY));
    expect(await read(world, book.id)).toMatchObject({
      status: "read",
      pagesRead: null,
      finishedOn: TODAY,
    });
    await edits.undo(applied!.undo);
    const { fieldsUpdatedAt: _, ...before } = book;
    expect(await read(world, book.id)).toMatchObject(before);
    expect(await live(book.id)).toEqual(days);
    // « Lu » celebrates; « Annuler » restores without a word.
    expect(quiet.atItemWrites).toEqual([false, true]);
  });

  it("« Vu », undone, on a film and on a series", async () => {
    const { items, edits } = world;
    for (const [mediaKind, from] of [
      ["film", "to_watch"],
      ["series", "in_progress"],
    ] as const) {
      const film = await items.createItem("movie", "Playtime", { status: from, mediaKind });
      const applied = await edits.apply(statusEdit(film.id, "watched", TODAY));
      expect(await read(world, film.id)).toMatchObject({ status: "watched", watchedAt: TODAY });
      await edits.undo(applied!.undo);
      const { fieldsUpdatedAt: _, ...before } = film;
      expect(await read(world, film.id)).toMatchObject(before);
    }
  });

  it("brings an older finish day back when « Lu » is left by mistake", async () => {
    const { items, edits } = world;
    const book = await items.createItem("book", "La Peste", {
      status: "read",
      finishedOn: "2019-03-12",
      rating: 5,
    });
    const applied = await edits.apply(statusEdit(book.id, "to_read", TODAY));
    expect(await read(world, book.id)).toMatchObject({ status: "to_read", finishedOn: null });
    await edits.undo(applied!.undo);
    expect(await read(world, book.id)).toMatchObject({
      status: "read",
      finishedOn: "2019-03-12",
      rating: 5,
    });
  });

  it("the status it already has writes nothing: a finish keeps its day", async () => {
    const { items, edits, repository } = world;
    const book = await items.createItem("book", "Dune", {
      status: "read",
      finishedOn: "2019-03-12",
    });
    await repository.clearOutbox([book.id]);
    expect(await edits.apply(statusEdit(book.id, "read", TODAY))).toBeNull();
    expect(await repository.outbox()).toEqual([]);
  });

  it("a finish day answered after « Lu » was left writes nothing", async () => {
    const { items, edits } = world;
    const book = await items.createItem("book", "La Peste", { status: "reading" });
    const answer = finishDateEdit(book.id, { kind: "date", date: "2020-05-06" }, TODAY);
    expect(await edits.apply(answer)).toBeNull();
    expect(await read(world, book.id)).toMatchObject({ finishedOn: null });
  });
});

describe("« Pas encore chez moi »", () => {
  it("is written alone, on whatever status, and undone", async () => {
    const { items, edits } = world;
    const book = await items.createItem("book", "Dune", {
      status: "read",
      finishedOn: "2019-03-12",
    });
    const applied = await edits.apply(itemEdit(book.id, () => ({ notOwned: true })));
    expect(applied!.before).toEqual({ notOwned: false });
    expect(await read(world, book.id)).toMatchObject({
      notOwned: true,
      status: "read",
      finishedOn: "2019-03-12",
    });
    await edits.undo(applied!.undo);
    expect((await read(world, book.id)).notOwned).toBe(false);
  });

  it("stays as it is when anything else changes", async () => {
    const { items, edits } = world;
    const book = await items.createItem("book", "Dune", { notOwned: true });
    const applied = await edits.apply(statusEdit(book.id, "read", TODAY));
    expect(applied!.before).not.toHaveProperty("notOwned");
    expect((await read(world, book.id)).notOwned).toBe(true);
  });
});

describe("the loan", () => {
  it("lent, its date changed, given back: one plan brings the text from before people back", async () => {
    const { items, edits, people } = world;
    const lea = await people.create({ name: "Léa" });
    const book = await items.createItem("book", "La Peste", {
      loanedTo: "Paul",
      loanedAt: "2026-01-02",
    });
    let undo: UndoPlan = [];
    const step = async (edit: FieldEdit) => {
      undo = mergeUndo(undo, (await edits.apply(edit))!.undo);
      const { loanedTo, loanedToPersonId, loanedAt } = await read(world, book.id);
      return { loanedTo, loanedToPersonId, loanedAt };
    };
    const lent = { loanedTo: null, loanedToPersonId: lea.id };
    expect(await step(loanEdit(book.id, lea.id, TODAY))).toEqual({ ...lent, loanedAt: TODAY });
    expect(await step(loanEdit(book.id, lea.id, "2026-11-30"))).toEqual({
      ...lent,
      loanedAt: "2026-11-30",
    });
    // No date without a person.
    expect(await step(loanReturnEdit(book.id))).toEqual({
      loanedTo: null,
      loanedToPersonId: null,
      loanedAt: null,
    });
    await edits.undo(undo);
    expect(await read(world, book.id)).toMatchObject({
      loanedTo: "Paul",
      loanedToPersonId: null,
      loanedAt: "2026-01-02",
    });
  });
});

describe("a name and its number", () => {
  const pairs = [
    ["série", seriesEdit, "book", ["seriesName", "seriesPosition"]],
    ["saga", sagaEdit, "movie", ["franchiseName", "franchiseOrder"]],
  ] as const;

  it.each(pairs)("%s: an empty name clears both, a number alone stays out", async (...row) => {
    const [, edit, type, [name, rank]] = row;
    const { items, edits } = world;
    const item = await items.createItem(type, "Titre", { [name]: "Dune", [rank]: 2 });
    const applied = await edits.apply(editOf(edit(item.id, "  ", "2")));
    expect(await read(world, item.id)).toMatchObject({ [name]: null, [rank]: null });
    expect(await edits.apply(editOf(edit(item.id, "", "7")))).toBeNull();
    await edits.undo(applied!.undo);
    expect(await read(world, item.id)).toMatchObject({ [name]: "Dune", [rank]: 2 });
  });

  it("refuses what isn't a number, and an order that isn't whole", () => {
    for (const typed of ["deux", "1,5", "Infinity"]) {
      expect(seriesEdit("b1", "Dune", typed)).toEqual({ error: "number" });
    }
    for (const typed of ["deux", "1.5"]) {
      expect(sagaEdit("f1", "Dune", typed)).toEqual({ error: "number" });
    }
  });
});

describe("the editions", () => {
  const library = () => world.items.listItems("book");
  const works = async () =>
    Object.fromEntries((await library()).map((book) => [book.title, book.workId]));

  async function shelf(workIds: Record<string, string | null>) {
    const ids: Record<string, string> = {};
    for (const [title, workId] of Object.entries(workIds)) {
      ids[title] = (await world.items.createItem("book", title, { workId })).id;
    }
    return ids;
  }

  it("linked, then undone on every book it wrote", async () => {
    const before = {
      Poche: null,
      Folio: "local:a",
      Relié: "local:a",
      Anglais: "OL1W",
      Autre: null,
    };
    const ids = await shelf(before);
    const { edits } = world;
    const first = await linkEditions(edits, await library(), ids.Poche!, ids.Folio!, "n1");
    expect(await works()).toEqual({ ...before, Poche: "local:a" });
    // Two groups become one, under the catalogue's name for the work.
    const second = await linkEditions(edits, await library(), ids.Poche!, ids.Anglais!, "n2");
    const one = "OL1W";
    expect(await works()).toEqual({ ...before, Poche: one, Folio: one, Relié: one });
    await edits.undo(mergeUndo(first, second));
    expect(await works()).toEqual(before);
  });

  it("two books no work holds take a new one; unlinked, then undone", async () => {
    const ids = await shelf({ Poche: null, Folio: null });
    const { edits } = world;
    await linkEditions(edits, await library(), ids.Poche!, ids.Folio!, "n1");
    expect(await works()).toEqual({ Poche: "local:n1", Folio: "local:n1" });
    const undo = await unlinkEdition(edits, await library(), ids.Poche!);
    expect(await works()).toEqual({ Poche: null, Folio: "local:n1" });
    await edits.undo(undo);
    expect(await works()).toEqual({ Poche: "local:n1", Folio: "local:n1" });
  });

  it("has nothing to undo when nothing links them, or when the catalogue does", async () => {
    const ids = await shelf({ Poche: null, Folio: "OL1W", Relié: "OL1W" });
    const { edits } = world;
    const books = await library();
    expect(await unlinkEdition(edits, books, ids.Poche!)).toEqual([]);
    expect(await unlinkEdition(edits, books, ids.Folio!)).toEqual([]);
    expect(await unlinkEdition(edits, books, "inconnu")).toEqual([]);
    expect(await linkEditions(edits, books, ids.Poche!, ids.Poche!, "n1")).toEqual([]);
  });

  it("leaves no book half linked when one can't be written", async () => {
    const before = { Poche: null, Folio: "local:a", Relié: "local:a" };
    const ids = await shelf({ ...before, Poche: "local:b" });
    const books = await library();
    await world.items.deleteItem(ids.Relié!);
    const refused = linkEditions(world.edits, books, ids.Folio!, ids.Poche!, "n1");
    await expect(refused).rejects.toThrow();
    expect(await works()).toEqual({ Poche: "local:b", Folio: "local:a" });
  });
});

describe("« Annuler » and a finish older than « Terminé quand ? »", () => {
  const ZONE = "Europe/Paris";
  const READ_2019 = "2019-03-12T10:00:00.000Z";
  const STATUS_2021 = "2021-06-01T10:00:00.000Z";
  const finishDay = (item: Item) => datedFinishDay(item, ZONE);

  /** « En cours » touched by mistake, then « Annuler », as each screen writes them. */
  const paths = {
    page: async (item: Item, to: ItemStatus) => {
      const applied = await world.edits.apply(statusEdit(item.id, to, TODAY));
      const between = await read(world, item.id);
      await world.edits.undo(applied!.undo);
      return between;
    },
    list: async (item: Item, to: ItemStatus) => {
      const { patch, undo } = statusChangePatch(item, to, TODAY);
      const between = await world.items.updateItem(item.id, patch);
      await world.items.updateItem(item.id, undo, { reading: { kind: "undo" } });
      return between;
    },
  };

  const finished = [
    {
      name: "a book, by its « Lu » stamp",
      type: "book",
      to: "reading",
      stamps: { status: STATUS_2021, read: READ_2019 },
      stored: { status: "read", finishedOn: "2019-03-12", finishDateUnknown: false },
    },
    {
      name: "a book without one, by its status stamp",
      type: "book",
      to: "reading",
      stamps: { status: STATUS_2021 },
      stored: { status: "read", finishedOn: "2021-06-01", finishDateUnknown: false },
    },
    {
      name: "a film",
      type: "movie",
      to: "paused",
      stamps: { status: STATUS_2021, watched: READ_2019 },
      stored: { status: "watched", watchedAt: "2019-03-12", finishDateUnknown: false },
    },
    {
      name: "a book nothing dates",
      type: "book",
      to: "to_read",
      stamps: {},
      stored: { status: "read", finishedOn: null, finishDateUnknown: true },
    },
  ] as const;

  it.each(finished.flatMap((row) => (["page", "list"] as const).map((from) => ({ ...row, from }))))(
    "$name: the same day, from the $from",
    async ({ type, to, stamps, stored, from }) => {
      const before = updateItem(makeItem({ type, status: stored.status }), {
        fieldsUpdatedAt: stamps,
      });
      await world.repository.put(before, { enqueue: false });
      const between = await paths[from](before, to);
      expect(between).toMatchObject({ status: to });
      expect(finishDay(between)).toBeNull();
      const after = await read(world, before.id);
      expect(after).toMatchObject(stored);
      expect(finishDay(after)).toBe(finishDay(before));
    },
  );

  it("any other undo writes what the change replaced, and nothing more", async () => {
    const { items, edits } = world;
    const undone = async (extra: CreateItemExtra, edit: (id: string) => FieldEdit) => {
      const book = await items.createItem("book", "Dune", extra);
      const applied = (await edits.apply(edit(book.id)))!;
      expect(applied.undo).toEqual([
        { kind: "fields", owner: { kind: "item", id: book.id }, values: applied.before },
      ]);
      return applied.before;
    };
    const to = (status: ItemStatus) => (id: string) => statusEdit(id, status, TODAY);
    expect(await undone({ status: "read", finishedOn: "2019-03-12" }, to("reading"))).toEqual({
      status: "read",
      finishedOn: "2019-03-12",
    });
    expect(await undone({ status: "read", finishDateUnknown: true }, to("reading"))).toEqual({
      status: "read",
      finishDateUnknown: true,
    });
    expect(await undone({ status: "to_read" }, to("reading"))).toEqual({ status: "to_read" });
    // The status stays, and its stamp still tells the day.
    expect(
      await undone({ status: "read" }, (id) => ({
        owner: { kind: "item", id },
        change: () => ({ notes: "Relire" }),
      })),
    ).toEqual({ notes: null });
    const answer = (id: string) => finishDateEdit(id, { kind: "today" }, TODAY);
    expect(await undone({ status: "read" }, answer)).toEqual({ finishedOn: null });
  });
});
