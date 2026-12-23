import { beforeEach, describe, expect, it } from "vitest";

import { mergeUndo } from "@/application/direct-edit/direct-edits";
import { EditTargetGoneError, type OwnerRef } from "@/application/direct-edit/types";
import { statusChangePatch } from "@/application/lists/list-view";
import { AchievementError } from "@/application/memories-growth/achievement-use-cases";
import { SouvenirError } from "@/application/memories-growth/souvenir-use-cases";
import type { Item } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";

import { achievementWith, buildItem } from "../people-places/fixtures";
import { editWorld, TODAY } from "./fixtures";

let world: ReturnType<typeof editWorld>;
beforeEach(() => {
  world = editWorld();
});

const souvenir = (id: string) => ({ kind: "souvenir" as const, id });
const item = (id: string) => ({ kind: "item" as const, id });

describe("applying an edit", () => {
  it("returns null and queues nothing when nothing changed", async () => {
    const { edits, souvenirs, souvenirStore, items, repository, bookQuotes, movieQuotes } = world;
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    const book = await items.createItem("book", "La Peste");
    const film = await items.createItem("movie", "Playtime");
    const bookQuote = await bookQuotes.addQuote(book.id, { text: "Mots", page: 3 });
    const movieQuote = await movieQuotes.addQuote(film.id, { text: "Mots" });
    souvenirStore.queued.clear();
    await repository.clearOutbox([book.id, film.id]);

    const unchanged = [
      edits.apply({ owner: souvenir(dinner.id), change: () => ({ title: " Dîner " }) }),
      edits.apply({
        owner: item(book.id),
        change: (row: Item) => ({ title: row.title, notes: null }),
      }),
      edits.apply({
        owner: { kind: "book_quote", id: bookQuote.id },
        change: () => ({ text: "Mots", page: 3 }),
      }),
      edits.apply({
        owner: { kind: "movie_quote", id: movieQuote.id },
        change: () => ({ context: null }),
      }),
    ];
    expect(await Promise.all(unchanged)).toEqual([null, null, null, null]);
    expect(await souvenirStore.outbox()).toEqual([]);
    expect(await repository.outbox()).toEqual([]);
  });

  it("returns the values replaced and undoes them, for each kind of thing", async () => {
    const { edits, souvenirs, items, bookQuotes, movieQuotes } = world;
    const dinner = await souvenirs.createSouvenir({ title: "Dîner", mood: "joyeux" });
    const book = await items.createItem("book", "La Peste", { author: "Camus" });
    const film = await items.createItem("movie", "Playtime");
    const bookQuote = await bookQuotes.addQuote(book.id, { text: "Avant", page: 3 });
    const movieQuote = await movieQuotes.addQuote(film.id, { text: "Avant", context: "Au bar" });

    const cases = [
      {
        edit: {
          owner: souvenir(dinner.id),
          change: () => ({ title: "Dîner chez Léa", mood: null, body: "Il pleuvait" }),
        },
        before: { title: "Dîner", mood: "joyeux", body: null },
        read: () => souvenirs.getSouvenir(dinner.id),
      },
      {
        edit: { owner: item(book.id), change: () => ({ author: null, notes: "Relire" }) },
        before: { author: "Camus", notes: null },
        read: () => items.getItem(book.id),
      },
      {
        edit: {
          owner: { kind: "book_quote" as const, id: bookQuote.id },
          change: () => ({ text: "Après", page: null }),
        },
        before: { text: "Avant", page: 3 },
        read: async () => (await bookQuotes.listQuotes(book.id))[0],
      },
      {
        edit: {
          owner: { kind: "movie_quote" as const, id: movieQuote.id },
          change: () => ({ context: null }),
        },
        before: { context: "Au bar" },
        read: async () => (await movieQuotes.listQuotes(film.id))[0],
      },
    ];
    for (const { edit, before, read } of cases) {
      const applied = await edits.apply(edit);
      expect(applied).toEqual({
        before,
        undo: [{ kind: "fields", owner: edit.owner, values: before }],
      });
      expect(await read()).toMatchObject(edit.change());
      await edits.undo(applied!.undo);
      expect(await read()).toMatchObject(before);
    }
  });

  it("changes the thing as it is now, not as the screen showed it", async () => {
    const { edits, souvenirs, people } = world;
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    const [lea, paul] = [
      await people.create({ name: "Léa" }),
      await people.create({ name: "Paul" }),
    ];
    const add = (id: string) =>
      edits.apply({
        owner: souvenir(dinner.id),
        change: (current: Souvenir) => ({
          links: [...current.links, { kind: "person" as const, id }],
        }),
      });
    const [, second] = await Promise.all([add(lea.id), add(paul.id)]);
    expect((await souvenirs.getSouvenir(dinner.id))!.links).toHaveLength(2);
    // A list of links comes back whole.
    await edits.undo(second!.undo);
    expect((await souvenirs.getSouvenir(dinner.id))!.links).toEqual([
      { kind: "person", id: lea.id },
    ]);
  });

  it("reads as null or false a field the stored row did not have", async () => {
    const { edits, repository, items } = world;
    const book: Partial<Item> = buildItem({ type: "book", title: "Ancien" });
    delete book.finishedOn;
    delete book.notOwned;
    await repository.put(book as Item, { enqueue: false });
    const applied = await edits.apply({
      owner: item(book.id!),
      change: () => ({ finishedOn: "2026-12-01", notOwned: true }),
    });
    expect(applied!.before).toEqual({ finishedOn: null, notOwned: false });
    await edits.undo(applied!.undo);
    expect(await items.getItem(book.id!)).toMatchObject({ finishedOn: null, notOwned: false });
  });

  it("says when the thing was deleted meanwhile, and keeps the other refusals", async () => {
    const { edits, souvenirs, items, bookQuotes, repository } = world;
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    await expect(
      edits.apply({ owner: souvenir(dinner.id), change: () => ({ title: "a".repeat(201) }) }),
    ).rejects.toEqual(new SouvenirError("title_too_long"));

    const book = await items.createItem("book", "La Peste");
    const quote = await bookQuotes.addQuote(book.id, { text: "Mots" });
    await souvenirs.deleteSouvenir(dinner.id);
    await items.deleteItem(book.id);
    await bookQuotes.deleteQuote(quote.id);
    await repository.clearOutbox([book.id]);
    const gone = [
      edits.apply({ owner: souvenir(dinner.id), change: () => ({ title: "Souper" }) }),
      edits.apply({ owner: item(book.id), change: () => ({ title: "L'Étranger" }) }),
      edits.apply({
        owner: { kind: "book_quote", id: quote.id },
        change: () => ({ text: "Autres" }),
      }),
      edits.apply({ owner: item("inconnu"), change: () => ({ title: "?" }) }),
      edits.remove(souvenir(dinner.id)),
    ];
    for (const refused of await Promise.allSettled(gone)) {
      expect(refused).toMatchObject({ reason: expect.any(EditTargetGoneError) });
    }
    expect(await repository.outbox()).toEqual([]);
  });
});

describe("a réalisation", () => {
  const achievement = (id: string) => ({ kind: "achievement" as const, id });

  it("written by the owner: returns what it replaced, and undoes it", async () => {
    const { edits, achievementUseCases } = world;
    const { id } = await achievementUseCases.createManualAchievement({
      title: "Semi-marathon",
      earnedOn: "2026-10-12",
    });
    const before = await achievementUseCases.getAchievement(id);
    const change = () => ({ title: "Semi de Paris", earnedOn: "2026-10-11", body: "Il pleuvait" });
    const applied = await edits.apply({ owner: achievement(id), change });
    const values = { title: "Semi-marathon", earnedOn: "2026-10-12", body: null };
    expect(applied).toEqual({
      before: values,
      undo: [{ kind: "fields", owner: achievement(id), values }],
    });
    expect(await achievementUseCases.getAchievement(id)).toMatchObject(change());
    await edits.undo(applied!.undo);
    expect(await achievementUseCases.getAchievement(id)).toMatchObject({
      ...before,
      fieldsUpdatedAt: expect.any(Object),
    });
    expect(
      await edits.apply({ owner: achievement(id), change: () => ({ body: "  " }) }),
    ).toBeNull();
  });

  it("written by Muni: never changed, still removed and brought back", async () => {
    const { edits, achievements } = world;
    const { id, title } = await achievements.upsert(achievementWith({ origin: "auto" }));
    const change = () => ({ title: "Autre" });
    await expect(edits.apply({ owner: achievement(id), change })).rejects.toEqual(
      new AchievementError("read_only"),
    );
    const plan = await edits.remove(achievement(id));
    expect((await achievements.get(id))!.deletedAt).not.toBeNull();
    await expect(edits.apply({ owner: achievement(id), change })).rejects.toThrow(
      EditTargetGoneError,
    );
    await edits.undo(plan);
    expect(await edits.textOf({ owner: achievement(id), field: "title" })).toEqual({
      state: "live",
      text: title,
    });
  });
});

describe("an idea's text (021 FR-014)", () => {
  const TEXT = "Repeindre le banc\nen bleu";
  const idea = (id: string) => ({ kind: "idea" as const, id });
  const write = (id: string, text: string) =>
    world.edits.apply({ owner: idea(id), change: () => ({ text }) });

  it("is written with its title, under one stamp, and both come back", async () => {
    const { edits, ideas, items } = world;
    const { id } = await ideas.createIdea({ text: TEXT });
    const applied = await write(id, " Repeindre la porte\r\nen bleu ");
    const written = (await items.getItem(id))!;
    expect(written).toMatchObject({
      title: "Repeindre la porte",
      notes: "Repeindre la porte\nen bleu",
    });
    expect(written.fieldsUpdatedAt.title).toBe(written.fieldsUpdatedAt.notes);
    expect(applied).toEqual({
      before: { text: TEXT },
      undo: [{ kind: "fields", owner: idea(id), values: { text: TEXT } }],
    });

    await edits.undo(applied!.undo);
    const back = (await items.getItem(id))!;
    expect(back).toMatchObject({ title: "Repeindre le banc", notes: TEXT, status: "open" });
    expect(back.fieldsUpdatedAt.title).toBe(back.fieldsUpdatedAt.notes);
  });

  it("stamps the title too when only the rest of the text changed", async () => {
    const { ideas, items } = world;
    const { id, fieldsUpdatedAt } = await ideas.createIdea({ text: TEXT });
    await write(id, "Repeindre le banc\nen vert");
    const written = (await items.getItem(id))!;
    expect(written.fieldsUpdatedAt.title).not.toBe(fieldsUpdatedAt.title);
    expect(written.fieldsUpdatedAt.title).toBe(written.fieldsUpdatedAt.notes);
  });

  it("writes nothing when the text is the same, and refuses an empty one", async () => {
    const { ideas, items, repository } = world;
    const { id } = await ideas.createIdea({ text: TEXT });
    await repository.clearOutbox([id]);
    expect(await write(id, ` ${TEXT}\n`)).toBeNull();
    await expect(write(id, " \n ")).rejects.toMatchObject({ code: "empty" });
    expect(await repository.outbox()).toEqual([]);
    expect((await items.getItem(id))!.notes).toBe(TEXT);
  });

  it("is refused once the idea is deleted, and « Restaurer » brings it back", async () => {
    const { edits, ideas } = world;
    const { id } = await ideas.createIdea({ text: TEXT });
    const plan = await edits.remove(idea(id));
    await expect(write(id, "Autre")).rejects.toBeInstanceOf(EditTargetGoneError);
    await edits.undo(plan);
    expect(await edits.textOf({ owner: idea(id), field: "text" })).toEqual({
      state: "live",
      text: TEXT,
    });
  });
});

describe.each(["person", "place"] as const)("a %s (017 FR-014)", (kind) => {
  const useCases = () => (kind === "person" ? world.people : world.places);
  const owner = (id: string) => ({ kind, id });

  it("changes its name and its word, one at a time, and puts each back", async () => {
    const { edits } = world;
    const { id } = await useCases().create({ name: "Cam", note: "Ma sœur" });
    const renamed = await edits.apply({
      owner: owner(id),
      change: () => ({ name: " Camille   Durand " }),
    });
    expect(renamed).toEqual({
      before: { name: "Cam" },
      undo: [{ kind: "fields", owner: owner(id), values: { name: "Cam" } }],
    });
    const emptied = await edits.apply({ owner: owner(id), change: () => ({ note: null }) });
    expect(emptied!.before).toEqual({ note: "Ma sœur" });
    expect(await useCases().get(id)).toMatchObject({ name: "Camille Durand", note: null });
    await edits.undo(emptied!.undo);
    await edits.undo(renamed!.undo);
    expect(await useCases().get(id)).toMatchObject({ name: "Cam", note: "Ma sœur" });
    expect(await edits.apply({ owner: owner(id), change: () => ({ name: " Cam " }) })).toBeNull();
  });

  it("takes a name someone else has, never an empty one", async () => {
    const { edits } = world;
    await useCases().create({ name: "Élodie" });
    const { id } = await useCases().create({ name: "Lo" });
    const taken = await edits.apply({ owner: owner(id), change: () => ({ name: "elodie" }) });
    expect((await useCases().list()).map(({ name }) => name).sort()).toEqual(["elodie", "Élodie"]);
    await edits.undo(taken!.undo);
    expect(await useCases().get(id)).toMatchObject({ name: "Lo" });
    await expect(
      edits.apply({ owner: owner(id), change: () => ({ name: "  " }) }),
    ).rejects.toMatchObject({ code: "name_required" });
  });

  it("is refused once deleted or merged; « Restaurer » brings it back by itself", async () => {
    const { edits } = world;
    const { id } = await useCases().create({ name: "Cam" });
    const camille = await useCases().create({ name: "Camille" });
    const rename = () => edits.apply({ owner: owner(id), change: () => ({ name: "Cam B." }) });

    const plan = await edits.remove(owner(id));
    await expect(rename()).rejects.toBeInstanceOf(EditTargetGoneError);
    await edits.undo(plan);
    expect(await edits.textOf({ owner: owner(id), field: "name" })).toEqual({
      state: "live",
      text: "Cam",
    });

    await useCases().markMerged(id, camille.id);
    await expect(rename()).rejects.toBeInstanceOf(EditTargetGoneError);
    await edits.undo([{ kind: "restore", owner: owner(id) }]);
    expect(await useCases().get(id)).toMatchObject({ mergedIntoId: null, deletedAt: null });
    expect(await rename()).not.toBeNull();
  });
});

describe("« Annuler »", () => {
  it("puts status, page and finish day back together, and records no reading day", async () => {
    const { edits, items, readingDays, quiet } = world;
    const book = await items.createItem("book", "La Peste", { status: "reading", pagesRead: 212 });
    const daysBefore = await readingDays.listByBook(book.id);

    const applied = await edits.apply({
      owner: item(book.id),
      change: (current: Item) => statusChangePatch(current, "read", TODAY).patch,
    });
    expect(await items.getItem(book.id)).toMatchObject({
      status: "read",
      pagesRead: null,
      finishedOn: TODAY,
    });
    expect(applied!.before).toEqual({ status: "reading", pagesRead: 212, finishedOn: null });

    await edits.undo(applied!.undo);
    expect(await items.getItem(book.id)).toMatchObject(applied!.before);
    const live = (await readingDays.listByBook(book.id)).filter((day) => day.deletedAt === null);
    expect(live.map((day) => [day.readOn, day.page])).toEqual(
      daysBefore.map((day) => [day.readOn, day.page]),
    );
    expect(quiet.atItemWrites).toEqual([false, true]);
    expect(quiet.now).toBe(false);
  });

  it("records the day of a new page, as today", async () => {
    const { edits, items, readingDays } = world;
    const book = await items.createItem("book", "La Peste", { status: "reading" });
    await edits.apply({ owner: item(book.id), change: () => ({ pagesRead: 40 }) });
    expect(await readingDays.listByBook(book.id)).toMatchObject([{ readOn: TODAY, page: 40 }]);
  });

  it("brings back what was removed, a citation with its words", async () => {
    const { edits, items, souvenirs, bookQuotes, movieQuotes } = world;
    const book = await items.createItem("book", "La Peste");
    const film = await items.createItem("movie", "Playtime");
    const dinner = await souvenirs.createSouvenir({ title: "Dîner" });
    const bookQuote = await bookQuotes.addQuote(book.id, { text: "Mots", page: 3 });
    const movieQuote = await movieQuotes.addQuote(film.id, { text: "Mots" });
    const owners: OwnerRef[] = [
      { kind: "book_quote", id: bookQuote.id },
      { kind: "movie_quote", id: movieQuote.id },
      souvenir(dinner.id),
      item(book.id),
    ];
    for (const owner of owners) {
      const field = owner.kind.endsWith("quote") ? "text" : "title";
      const { text } = (await edits.textOf({ owner, field }))!;
      const plan = await edits.remove(owner);
      expect(plan).toEqual([{ kind: "restore", owner }]);
      expect(await edits.textOf({ owner, field })).toEqual({ state: "deleted", text });
      await edits.undo(plan);
      expect(await edits.textOf({ owner, field })).toEqual({ state: "live", text });
    }
    expect(await bookQuotes.listQuotes(book.id)).toMatchObject([{ text: "Mots", page: 3 }]);
  });

  it("undoes a whole sheet, the person it created included", async () => {
    const { edits, souvenirs, people } = world;
    const lea = await people.create({ name: "Léa" });
    const dinner = await souvenirs.createSouvenir({
      title: "Dîner",
      links: [{ kind: "person", id: lea.id }],
    });
    const created = await people.create({ name: "Paul" });
    const first = await edits.apply({
      owner: souvenir(dinner.id),
      change: () => ({ links: [{ kind: "person" as const, id: created.id }] }),
    });
    const second = await edits.apply({ owner: souvenir(dinner.id), change: () => ({ links: [] }) });
    await edits.undo(
      mergeUndo(
        [{ kind: "remove_if_unused", entity: "person", id: created.id }, ...first!.undo],
        second!.undo,
      ),
    );
    expect((await souvenirs.getSouvenir(dinner.id))!.links).toEqual([
      { kind: "person", id: lea.id },
    ]);
    expect((await people.list()).map((person) => person.name)).toEqual(["Léa"]);
  });
});

describe("removing what a sheet created", () => {
  const undoCreation = (entity: "person" | "place", id: string) =>
    world.edits.undo([{ kind: "remove_if_unused", entity, id }]);

  it("takes away a person or a place nothing holds, once", async () => {
    const paul = await world.people.create({ name: "Paul" });
    const lyon = await world.places.create({ name: "Lyon" });
    await undoCreation("person", paul.id);
    await undoCreation("person", paul.id);
    await undoCreation("place", lyon.id);
    expect(await world.people.list()).toEqual([]);
    expect(await world.places.list()).toEqual([]);
  });

  it.each(["souvenir", "recommendation", "loan", "item link", "réalisation", "merge"])(
    "keeps a person held by a %s",
    async (holder) => {
      const { people, souvenirs, items, achievements } = world;
      const paul = await people.create({ name: "Paul" });
      const links = [{ kind: "person" as const, id: paul.id }];
      if (holder === "souvenir") await souvenirs.createSouvenir({ title: "Dîner", links });
      if (holder === "recommendation") {
        await items.createItem("book", "La Peste", { recommendedByPersonId: paul.id });
      }
      if (holder === "loan") {
        await items.createItem("book", "La Peste", {
          loanedToPersonId: paul.id,
          loanedAt: TODAY,
        });
      }
      if (holder === "item link") await items.createItem("recipe", "Tarte", { links });
      if (holder === "réalisation") await achievements.upsert(achievementWith({ links }));
      if (holder === "merge") {
        const twin = await people.create({ name: "Paul B." });
        await people.markMerged(twin.id, paul.id);
      }
      await undoCreation("person", paul.id);
      expect((await people.list()).map((person) => person.id)).toEqual([paul.id]);
    },
  );
});

describe("reading a text", () => {
  it("gives an empty text for nothing, and null for a thing unknown here", async () => {
    const dinner = await world.souvenirs.createSouvenir({ title: "Dîner" });
    const ref = { owner: souvenir(dinner.id), field: "body" };
    expect(await world.edits.textOf(ref)).toEqual({ state: "live", text: "" });
    expect(await world.edits.textOf({ ...ref, owner: item("inconnu") })).toBeNull();
  });
});
