import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createSouvenirUseCases } from "@/application/memories-growth/souvenir-use-cases";
import { reconcileLegacyText } from "@/application/people-places/reconcile-legacy-text";
import { GENESIS_STAMP, personIdForName, placeIdForName } from "@/domain/named-entity";
import type { Item } from "@/domain/item";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import type { Souvenir } from "@/domain/souvenir";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildPerson, buildPlace, souvenirWith } from "./fixtures";

const T0 = Date.parse("2026-12-13T10:00:00.000Z");

function device(name = "dddddddd-dddd-4ddd-8ddd-dddddddddddd") {
  const repository = new InMemoryItemRepository();
  void repository.meta.set("deviceId", name);
  let counter = 0;
  let clock = T0;
  const now = () => (clock += 1000);
  const idGenerator = {
    newId: () => `17e30000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`,
  };
  const items = createItemUseCases({ repository, idGenerator, now });
  const souvenirStore = memorySyncedStore<Souvenir>();
  const souvenirs = createSouvenirUseCases({
    souvenirs: souvenirStore,
    meta: repository.meta,
    idGenerator,
    now,
  });
  const persons = memorySyncedStore<Person>();
  const places = memorySyncedStore<Place>();
  const run = () =>
    reconcileLegacyText({
      items: { list: () => repository.query(), update: (id, patch) => items.updateItem(id, patch) },
      souvenirs: {
        list: () => souvenirStore.list(),
        update: (id, patch) => souvenirs.updateSouvenir(id, patch),
      },
      persons,
      places,
      now,
    });
  return { repository, items, souvenirStore, persons, places, run };
}

/** Writes a row as an older app version would have: legacy text, no person. */
async function legacy(
  d: ReturnType<typeof device>,
  type: Item["type"],
  fields: Partial<Item>,
  extra: Partial<Item> = {},
) {
  const item = await d.items.createItem(type, `${type} ${Math.random()}`, extra as never);
  return d.items.updateItem(item.id, fields);
}

describe("reconcile legacy « Conseillé par » and « Prêté à » text (FR-018, FR-019)", () => {
  it("groups names by key, shows the most frequent spelling, links every item", async () => {
    const d = device();
    const a = await legacy(d, "book", { recommendedBy: "Camille" });
    const b = await legacy(d, "movie", { recommendedBy: "camille " });
    const c = await legacy(d, "music_artist", { recommendedBy: "Camille" });
    const papa = await legacy(d, "book", { recommendedBy: "Papa" });

    const result = await d.run();
    expect(result.changed).toBeGreaterThan(0);

    const camilleId = await personIdForName("Camille");
    expect(await d.persons.get(camilleId)).toMatchObject({
      name: "Camille",
      note: null,
      fieldsUpdatedAt: {
        name: GENESIS_STAMP,
        note: GENESIS_STAMP,
        mergedIntoId: GENESIS_STAMP,
        deletedAt: GENESIS_STAMP,
      },
    });
    for (const item of [a, b, c]) {
      expect(await d.items.getItem(item.id)).toMatchObject({
        recommendedByPersonId: camilleId,
        recommendedBy: null,
      });
    }
    expect((await d.items.getItem(papa.id))!.recommendedByPersonId).toBe(
      await personIdForName("papa"),
    );
    expect(await d.persons.list()).toHaveLength(2);
  });

  it("converts rows stored before 017, which lack the person keys", async () => {
    const d = device();
    const lent = await legacy(d, "book", {
      recommendedBy: "Camille",
      loanedTo: "Léa",
      loanedAt: "2026-11-08",
    });
    // An IndexedDB row written by an older version: no person keys, no text stamps.
    const old: Record<string, unknown> = { ...lent, fieldsUpdatedAt: {} };
    for (const key of ["recommendedByPersonId", "loanedToPersonId", "links"]) delete old[key];
    await d.repository.put(old as Item, { enqueue: false });

    await d.run();
    expect(await d.items.getItem(lent.id)).toMatchObject({
      recommendedByPersonId: await personIdForName("Camille"),
      recommendedBy: null,
      loanedToPersonId: await personIdForName("Léa"),
      loanedTo: null,
      loanedAt: "2026-11-08",
    });
    expect(await d.persons.list()).toHaveLength(2);
  });

  it("breaks spelling ties in French order", async () => {
    const d = device();
    await legacy(d, "book", { recommendedBy: "élodie" });
    await legacy(d, "book", { recommendedBy: "Élodie" });
    await d.run();
    expect((await d.persons.get(await personIdForName("elodie")))!.name).toBe("élodie");
  });

  it("converts a loan, keeping its day", async () => {
    const d = device();
    const lent = await legacy(d, "book", { loanedTo: "Léa", loanedAt: "2026-11-08" });
    await d.run();
    expect(await d.items.getItem(lent.id)).toMatchObject({
      loanedToPersonId: await personIdForName("Léa"),
      loanedTo: null,
      loanedAt: "2026-11-08",
    });
  });

  it("keeps an over-long name whole in the note", async () => {
    const d = device();
    const long = `Camille ${"de la Montagne ".repeat(10)}`.trim();
    await legacy(d, "book", { recommendedBy: long });
    await d.run();
    const person = (await d.persons.list())[0]!;
    expect(person.name).toHaveLength(100);
    expect(person.note).toBe(long);
  });

  it("only clears blank text", async () => {
    const d = device();
    const blank = await legacy(d, "book", { recommendedBy: "   " });
    await d.run();
    expect(await d.items.getItem(blank.id)).toMatchObject({
      recommendedBy: null,
      recommendedByPersonId: null,
    });
    expect(await d.persons.list()).toEqual([]);
  });

  it("is idempotent: a second run writes nothing", async () => {
    const d = device();
    await legacy(d, "book", { recommendedBy: "Camille", loanedTo: "Léa", loanedAt: "2026-11-08" });
    await d.run();
    const before = JSON.stringify(await d.repository.query({ includeDeleted: true }));
    const queued = [...d.persons.queued];
    expect((await d.run()).changed).toBe(0);
    expect(JSON.stringify(await d.repository.query({ includeDeleted: true }))).toBe(before);
    expect([...d.persons.queued]).toEqual(queued);
  });

  it("gives two devices the same ids and rows", async () => {
    const one = device("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const two = device("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    for (const d of [one, two]) {
      await legacy(d, "book", { recommendedBy: "Camille" });
      await legacy(d, "movie", { recommendedBy: "Papa" });
      await d.run();
    }
    expect(await one.persons.list()).toEqual(
      expect.arrayContaining(
        (await two.persons.list()).map((row) =>
          expect.objectContaining({ id: row.id, name: row.name }),
        ),
      ),
    );
  });

  it("converts text an older app version writes later", async () => {
    const d = device();
    const book = await legacy(d, "book", { recommendedBy: "Camille" });
    await d.run();
    await d.items.updateItem(book.id, { recommendedBy: "Léa" });
    await d.run();
    expect(await d.items.getItem(book.id)).toMatchObject({
      recommendedByPersonId: await personIdForName("Léa"),
      recommendedBy: null,
    });
  });

  it("drops text older than the person field already set", async () => {
    const d = device();
    const camille = buildPerson({ name: "Camille" });
    await d.persons.upsert(camille);
    const book = await d.items.createItem("book", "Livre");
    // The text was written first (older stamp), the person afterwards.
    await d.items.updateItem(book.id, { recommendedBy: "Paul" });
    await d.items.updateItem(book.id, { recommendedByPersonId: camille.id });
    await d.run();
    expect(await d.items.getItem(book.id)).toMatchObject({
      recommendedByPersonId: camille.id,
      recommendedBy: null,
    });
    expect(await d.persons.list()).toHaveLength(1);
  });

  it("follows a merge to the survivor and still links a deleted person", async () => {
    const d = device();
    const survivor = buildPerson({ name: "Camille" });
    const camId = await personIdForName("Cam");
    await d.persons.upsert(
      buildPerson({
        id: camId,
        name: "Cam",
        mergedIntoId: survivor.id,
        deletedAt: "2026-12-01T00:00:00.000Z",
      }),
    );
    await d.persons.upsert(survivor);
    const leaId = await personIdForName("Léa");
    await d.persons.upsert(
      buildPerson({ id: leaId, name: "Léa", deletedAt: "2026-12-01T00:00:00.000Z" }),
    );
    const a = await legacy(d, "book", { recommendedBy: "Cam" });
    const b = await legacy(d, "book", { recommendedBy: "Léa" });
    await d.run();
    expect((await d.items.getItem(a.id))!.recommendedByPersonId).toBe(survivor.id);
    expect((await d.items.getItem(b.id))!.recommendedByPersonId).toBe(leaId);
  });

  it("leaves deleted items alone", async () => {
    const d = device();
    const book = await legacy(d, "book", { recommendedBy: "Camille" });
    await d.items.deleteItem(book.id);
    await d.run();
    expect(await d.persons.list()).toEqual([]);
  });
});

describe("reconcile the souvenir's free-text place (US3)", () => {
  it("links the place once, clears the text and groups by key", async () => {
    const d = device();
    const one = souvenirWith({ place: "Strasbourg" });
    const two = souvenirWith({ place: "strasbourg " });
    const three = souvenirWith({ place: " Strasbourg" });
    for (const souvenir of [one, two, three]) await d.souvenirStore.upsert(souvenir);
    await d.run();
    const placeId = await placeIdForName("Strasbourg");
    expect(await d.places.get(placeId)).toMatchObject({ name: "Strasbourg" });
    for (const souvenir of [one, two, three]) {
      expect(await d.souvenirStore.get(souvenir.id)).toMatchObject({
        place: null,
        links: [{ kind: "place", id: placeId }],
      });
    }
    expect((await d.run()).changed).toBe(0);
  });

  it("links the text to the place of that name already made in the app (US3 AS3)", async () => {
    const d = device();
    // « Nouveau lieu « Strasbourg » » from the picker: a random id, not the migration's.
    const made = buildPlace({ id: "91ace000-0000-4000-8000-0000000000aa", name: "Strasbourg" });
    const twin = buildPlace({ id: "91ace000-0000-4000-8000-0000000000bb", name: "STRASBOURG" });
    await d.places.upsert(twin);
    await d.places.upsert(made);
    const legacyOne = souvenirWith({ place: "strasbourg" });
    await d.souvenirStore.upsert(legacyOne);
    await d.run();
    // The smallest live id with that name wins, so every device picks the same place.
    expect((await d.souvenirStore.get(legacyOne.id))!.links).toEqual([
      { kind: "place", id: made.id },
    ]);
    expect(await d.places.list()).toHaveLength(2);
  });

  it("does the same for people: typed text joins the person already there", async () => {
    const d = device();
    const camille = buildPerson({ id: "9e750000-0000-4000-8000-0000000000aa", name: "Camille" });
    await d.persons.upsert(camille);
    await d.persons.upsert(
      buildPerson({
        id: "9e750000-0000-4000-8000-000000000001",
        name: "Camille",
        deletedAt: "2026-12-01T10:00:00.000Z",
      }),
    );
    const book = await legacy(d, "book", { recommendedBy: "camille" });
    await d.run();
    expect((await d.items.getItem(book.id))!.recommendedByPersonId).toBe(camille.id);
    expect(await d.persons.list()).toHaveLength(2);
  });

  it("keeps the text when the souvenir has no room for one more link", async () => {
    const d = device();
    const full = souvenirWith({
      place: "Paris",
      links: Array.from({ length: 20 }, (_, index) => ({
        kind: "plant" as const,
        id: `44444444-2222-4333-8444-${String(index).padStart(12, "0")}`,
      })),
    });
    await d.souvenirStore.upsert(full);
    await d.run();
    expect((await d.souvenirStore.get(full.id))!.place).toBe("Paris");
  });
});
