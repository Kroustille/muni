import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createSouvenirUseCases } from "@/application/memories-growth/souvenir-use-cases";
import {
  createMergeActions,
  rewriteItemReferences,
  rewriteLinks,
} from "@/application/people-places/merge";
import { createPeoplePlacesUseCases } from "@/application/people-places/people-places-use-cases";
import { mergedResolution } from "@/application/people-places/resolve-merged";
import type { Achievement } from "@/domain/achievement";
import { PeoplePlacesError } from "@/domain/named-entity";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { achievementWith, buildItem, buildPerson, buildPlace, souvenirWith } from "./fixtures";

/** 017 US4 (T1734): merge people or places, and repair references after every pull. */

const T0 = Date.parse("2026-12-13T10:00:00.000Z");

const ID = (n: number) => `9e750000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PLACE = (n: number) => `91ace000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function device(deviceId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd") {
  const repository = new InMemoryItemRepository();
  void repository.meta.set("deviceId", deviceId);
  let counter = 0;
  let clock = T0;
  const now = () => (clock += 1000);
  const idGenerator = {
    newId: () => `17e40000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`,
  };
  const items = createItemUseCases({ repository, idGenerator, now });
  const souvenirStore = memorySyncedStore<Souvenir>();
  const souvenirs = createSouvenirUseCases({
    souvenirs: souvenirStore,
    meta: repository.meta,
    idGenerator,
    now,
  });
  const achievementStore = memorySyncedStore<Achievement>();
  const persons = memorySyncedStore<Person>();
  const places = memorySyncedStore<Place>();
  const entities = createPeoplePlacesUseCases({
    stores: { persons, places },
    meta: repository.meta,
    idGenerator,
    now,
  });
  const actions = createMergeActions({
    people: entities.people,
    places: entities.places,
    owners: {
      items: {
        list: () => repository.query(),
        update: (id, patch) => items.updateItem(id, patch),
      },
      souvenirs: {
        list: () => souvenirStore.list(),
        setLinks: (id, links) => souvenirs.updateSouvenir(id, { links }),
      },
      achievements: {
        list: () => achievementStore.list(),
        setLinks: async (id, links) => {
          const row = (await achievementStore.get(id))!;
          await achievementStore.upsert({ ...row, links });
        },
      },
    },
  });
  return { repository, items, souvenirStore, achievementStore, persons, places, entities, actions };
}

const person = (id: string) => ({ kind: "person" as const, id });
const place = (id: string) => ({ kind: "place" as const, id });

describe("rewriting references (pure)", () => {
  const resolve = (id: string) => (id === ID(1) ? ID(2) : id);

  it("rewrites the item's role fields and links, once each", () => {
    const item = buildItem({
      type: "book",
      title: "Dune",
      recommendedByPersonId: ID(1),
      loanedToPersonId: ID(1),
      loanedAt: "2026-11-08",
      links: [person(ID(1)), person(ID(2)), person(ID(3)), place(PLACE(1))],
    });
    expect(rewriteItemReferences(item, "person", resolve)).toEqual({
      recommendedByPersonId: ID(2),
      loanedToPersonId: ID(2),
      // Camille already holds the roles: her simple link goes.
      links: [person(ID(3)), place(PLACE(1))],
    });
    expect(rewriteItemReferences(item, "place", resolve)).toBeNull();
  });

  it("returns null when nothing points to a merged entity", () => {
    const item = buildItem({ type: "recipe", title: "Tarte", links: [person(ID(3))] });
    expect(rewriteItemReferences(item, "person", resolve)).toBeNull();
    expect(rewriteLinks([person(ID(3)), place(PLACE(1))], "person", resolve)).toBeNull();
  });

  it("dedupes souvenir and réalisation links after the rewrite, order kept", () => {
    expect(
      rewriteLinks([person(ID(1)), place(PLACE(1)), person(ID(2))], "person", resolve),
    ).toEqual([person(ID(2)), place(PLACE(1))]);
  });
});

describe("merge (FR-015)", () => {
  async function seed(d: ReturnType<typeof device>) {
    const cam = await d.entities.people.create({ name: "Cam", note: "Ma sœur" });
    const camille = await d.entities.people.create({ name: "Camille" });
    const book = await d.items.createItem("book", "Dune", { recommendedByPersonId: cam.id });
    const recipe = await d.items.createItem("recipe", "Tarte", {
      links: [{ kind: "person", id: cam.id }],
    });
    const one = souvenirWith({ links: [person(cam.id), person(camille.id)] });
    const two = souvenirWith({ links: [person(cam.id)] });
    await d.souvenirStore.upsert(one);
    await d.souvenirStore.upsert(two);
    const earned = achievementWith({ links: [person(cam.id)] });
    await d.achievementStore.upsert(earned);
    return { cam, camille, book, recipe, one, two, earned };
  }

  it("moves every link to the target, adopts the note, retires the source", async () => {
    const d = device();
    const { cam, camille, book, recipe, one, two, earned } = await seed(d);

    const target = await d.actions.merge("person", cam.id, camille.id);
    expect(target).toMatchObject({ id: camille.id, note: "Ma sœur" });

    expect((await d.items.getItem(book.id))!.recommendedByPersonId).toBe(camille.id);
    expect((await d.items.getItem(recipe.id))!.links).toEqual([person(camille.id)]);
    expect((await d.souvenirStore.get(one.id))!.links).toEqual([person(camille.id)]);
    expect((await d.souvenirStore.get(two.id))!.links).toEqual([person(camille.id)]);
    expect((await d.achievementStore.get(earned.id))!.links).toEqual([person(camille.id)]);

    const source = await d.entities.people.get(cam.id, { includeDeleted: true });
    expect(source).toMatchObject({ mergedIntoId: camille.id, deletedAt: expect.any(String) });
    expect((await d.entities.people.list()).map((row) => row.name)).toEqual(["Camille"]);
    // SC-004: no reference to Cam is left.
    expect((await d.actions.repair()).changed).toBe(0);
  });

  it("keeps the target's own note", async () => {
    const d = device();
    const lea = await d.entities.people.create({ name: "Léa", note: "Voisine" });
    const lea2 = await d.entities.people.create({ name: "Lea", note: "Collègue" });
    expect(await d.actions.merge("person", lea2.id, lea.id)).toMatchObject({ note: "Voisine" });
  });

  it("refuses a merge into itself, into a deleted target, or of an unknown source", async () => {
    const d = device();
    const a = await d.entities.people.create({ name: "A" });
    const b = await d.entities.people.create({ name: "B" });
    await d.entities.people.remove(b.id);
    await expect(d.actions.merge("person", a.id, a.id)).rejects.toThrow(PeoplePlacesError);
    await expect(d.actions.merge("person", a.id, b.id)).rejects.toMatchObject({
      code: "merge_target",
    });
    await expect(d.actions.merge("person", ID(99), a.id)).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("merges places the same way", async () => {
    const d = device();
    const stras = await d.entities.places.create({ name: "Strasbourg" });
    const sxb = await d.entities.places.create({ name: "Strasbourg centre" });
    const souvenir = souvenirWith({ links: [place(sxb.id), person(ID(3))] });
    await d.souvenirStore.upsert(souvenir);
    await d.actions.merge("place", sxb.id, stras.id);
    expect((await d.souvenirStore.get(souvenir.id))!.links).toEqual([
      place(stras.id),
      person(ID(3)),
    ]);
  });
});

describe("repair after a pull (data-model § Merge and repair)", () => {
  it("rewrites references that arrived after the merge", async () => {
    const d = device();
    const cam = buildPerson({
      id: ID(1),
      name: "Cam",
      mergedIntoId: ID(2),
      deletedAt: "2026-12-12T10:00:00.000Z",
    });
    const camille = buildPerson({ id: ID(2), name: "Camille" });
    await d.persons.upsert(cam);
    await d.persons.upsert(camille);
    // Linked to Cam on an offline device, pulled now.
    const late = souvenirWith({ links: [person(ID(1))] });
    await d.souvenirStore.upsert(late);
    const book = await d.items.createItem("book", "Dune", {
      loanedToPersonId: ID(1),
      loanedAt: "2026-12-01",
    });

    const { changed } = await d.actions.repair();
    expect(changed).toBe(2);
    expect((await d.souvenirStore.get(late.id))!.links).toEqual([person(ID(2))]);
    expect(await d.items.getItem(book.id)).toMatchObject({
      loanedToPersonId: ID(2),
      loanedAt: "2026-12-01",
    });
    expect((await d.actions.repair()).changed).toBe(0);
  });

  it("follows chains to the survivor", async () => {
    const d = device();
    await d.persons.upsert(
      buildPerson({ id: ID(1), mergedIntoId: ID(2), deletedAt: "2026-12-10T10:00:00.000Z" }),
    );
    await d.persons.upsert(
      buildPerson({ id: ID(2), mergedIntoId: ID(3), deletedAt: "2026-12-11T10:00:00.000Z" }),
    );
    await d.persons.upsert(buildPerson({ id: ID(3) }));
    const souvenir = souvenirWith({ links: [person(ID(1)), person(ID(2))] });
    await d.souvenirStore.upsert(souvenir);
    await d.actions.repair();
    expect((await d.souvenirStore.get(souvenir.id))!.links).toEqual([person(ID(3))]);
  });

  it("opposite merges from two devices: the smallest id comes back, the same everywhere", async () => {
    const results: string[][] = [];
    for (const deviceId of [
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ]) {
      const d = device(deviceId);
      // A into B here, B into A there: both arrive.
      await d.persons.upsert(
        buildPerson({
          id: ID(2),
          name: "Camille",
          mergedIntoId: ID(1),
          deletedAt: "2026-12-12T10:00:00.000Z",
        }),
      );
      await d.persons.upsert(
        buildPerson({
          id: ID(1),
          name: "Cam",
          mergedIntoId: ID(2),
          deletedAt: "2026-12-12T11:00:00.000Z",
        }),
      );
      const souvenir = souvenirWith({ links: [person(ID(2))] });
      await d.souvenirStore.upsert(souvenir);
      await d.actions.repair();
      const survivor = await d.entities.people.get(ID(1));
      expect(survivor).toMatchObject({ mergedIntoId: null, deletedAt: null });
      expect(await d.entities.people.get(ID(2))).toBeUndefined();
      results.push((await d.souvenirStore.get(souvenir.id))!.links.map((link) => link.id));
      expect(mergedResolution(await d.persons.list())(ID(2))).toBe(ID(1));
    }
    expect(results[0]).toEqual([ID(1)]);
    expect(results[1]).toEqual(results[0]);
  });

  it("leaves plain tombstones alone: they show « supprimé »", async () => {
    const d = device();
    await d.persons.upsert(buildPerson({ id: ID(1), deletedAt: "2026-12-12T10:00:00.000Z" }));
    const souvenir = souvenirWith({ links: [person(ID(1))] });
    await d.souvenirStore.upsert(souvenir);
    expect((await d.actions.repair()).changed).toBe(0);
    expect((await d.souvenirStore.get(souvenir.id))!.links).toEqual([person(ID(1))]);
  });

  it("repairs place references too", async () => {
    const d = device();
    await d.places.upsert(
      buildPlace({ id: PLACE(1), mergedIntoId: PLACE(2), deletedAt: "2026-12-12T10:00:00.000Z" }),
    );
    await d.places.upsert(buildPlace({ id: PLACE(2) }));
    const recipe = await d.items.createItem("recipe", "Kouglof", {
      links: [place(PLACE(1))] as never,
    });
    await d.actions.repair();
    expect((await d.items.getItem(recipe.id))!.links).toEqual([place(PLACE(2))]);
  });
});
