import { describe, expect, it } from "vitest";

import { createPeoplePlacesUseCases } from "@/application/people-places/people-places-use-cases";
import { canonicalId, mergedResolution } from "@/application/people-places/resolve-merged";
import { PeoplePlacesError } from "@/domain/named-entity";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildPerson } from "./fixtures";

const T0 = Date.parse("2026-12-13T10:00:00.000Z");

function setup() {
  const persons = memorySyncedStore<Person>();
  const places = memorySyncedStore<Place>();
  const meta = new Map<string, unknown>();
  let counter = 0;
  let clock = T0;
  const useCases = createPeoplePlacesUseCases({
    stores: { persons, places },
    meta: {
      get: async (key) => meta.get(key) as never,
      set: async (key, value) => void meta.set(key, value),
    },
    idGenerator: {
      newId: () => `0e170000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`,
    },
    now: () => (clock += 1000),
  });
  return { useCases, persons, places };
}

describe("people and places use cases (FR-001, FR-002, FR-014, FR-017)", () => {
  it("creates a person from a name alone, stamped and queued", async () => {
    const { useCases, persons } = setup();
    const camille = await useCases.people.create({ name: "  Camille " });
    expect(camille).toMatchObject({ name: "Camille", note: null, mergedIntoId: null });
    expect(Object.keys(camille.fieldsUpdatedAt).sort()).toEqual([
      "deletedAt",
      "mergedIntoId",
      "name",
      "note",
    ]);
    expect(persons.queued.has(camille.id)).toBe(true);
  });

  it("refuses a blank or long name with a code", async () => {
    const { useCases } = setup();
    await expect(useCases.people.create({ name: " " })).rejects.toMatchObject({
      code: "name_required",
    });
    await expect(useCases.places.create({ name: "x".repeat(121) })).rejects.toBeInstanceOf(
      PeoplePlacesError,
    );
    expect((await useCases.places.create({ name: "x".repeat(120) })).name).toHaveLength(120);
  });

  it("lists live people in French order", async () => {
    const { useCases } = setup();
    for (const name of ["Zoé", "élodie", "Camille", "Éric"]) await useCases.people.create({ name });
    const gone = await useCases.people.create({ name: "Aline" });
    await useCases.people.remove(gone.id);
    expect((await useCases.people.list()).map((person) => person.name)).toEqual([
      "Camille",
      "élodie",
      "Éric",
      "Zoé",
    ]);
  });

  it("finds a person by name ignoring case and accents, or creates one", async () => {
    const { useCases } = setup();
    const camille = await useCases.people.create({ name: "Camille" });
    expect((await useCases.people.findOrCreate("camîlle ")).id).toBe(camille.id);
    expect(await useCases.people.findByName("CAMILLE")).toMatchObject({ id: camille.id });
    const lea = await useCases.people.findOrCreate("Léa");
    expect(lea.id).not.toBe(camille.id);
    expect(await useCases.people.list()).toHaveLength(2);
  });

  it("renames and notes, stamping only what changed", async () => {
    const { useCases } = setup();
    const created = await useCases.people.create({ name: "Cam" });
    const renamed = await useCases.people.rename(created.id, "Camille");
    expect(renamed.name).toBe("Camille");
    expect(renamed.fieldsUpdatedAt.name).not.toBe(created.fieldsUpdatedAt.name);
    expect(renamed.fieldsUpdatedAt.note).toBe(created.fieldsUpdatedAt.note);
    const noted = await useCases.people.setNote(created.id, " Ma sœur ");
    expect(noted.note).toBe("Ma sœur");
    expect(await useCases.people.setNote(created.id, "Ma sœur")).toEqual(noted);
    expect((await useCases.people.setNote(created.id, "  ")).note).toBeNull();
  });

  it("deletes softly and restores (undo)", async () => {
    const { useCases } = setup();
    const place = await useCases.places.create({ name: "Strasbourg" });
    const removed = await useCases.places.remove(place.id);
    expect(removed.deletedAt).not.toBeNull();
    expect(await useCases.places.get(place.id)).toBeUndefined();
    expect(await useCases.places.get(place.id, { includeDeleted: true })).toBeDefined();
    expect((await useCases.places.restore(place.id)).deletedAt).toBeNull();
    await expect(
      useCases.places.rename("0e170000-0000-4000-8000-0000000000ff", "x"),
    ).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("edits what the row holds now, cleans it, and gives both sides of the write (028)", async () => {
    const { useCases, persons } = setup();
    const { people } = useCases;
    const cam = await people.create({ name: "Cam" });
    persons.queued.clear();
    const { before, after } = await people.edit(cam.id, (current) => ({
      name: ` ${current.name}ille   Durand `,
    }));
    expect(before).toEqual(cam);
    expect(after).toMatchObject({ name: "Camille Durand", note: null });
    expect(after.fieldsUpdatedAt).toEqual({
      ...cam.fieldsUpdatedAt,
      name: after.fieldsUpdatedAt.name,
    });
    expect(after.fieldsUpdatedAt.name).not.toBe(cam.fieldsUpdatedAt.name);
    expect(await persons.outbox()).toEqual([cam.id]);

    persons.queued.clear();
    const same = await people.edit(cam.id, () => ({ name: "Camille  Durand", note: " " }));
    expect(same.after).toBe(same.before);
    expect(await persons.outbox()).toEqual([]);

    await expect(people.edit(cam.id, () => ({ name: " " }))).rejects.toMatchObject({
      code: "name_required",
    });
    await expect(people.edit(cam.id, () => ({ note: "x".repeat(2001) }))).rejects.toMatchObject({
      code: "note_too_long",
    });
    await people.remove(cam.id);
    await expect(people.edit(cam.id, () => ({ name: "Autre" }))).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("keeps what a sync wrote between the reading and the writing (028)", async () => {
    const { useCases, persons } = setup();
    const cam = await useCases.people.create({ name: "Cam" });
    const { update } = persons;
    persons.update = async (id, change) => {
      persons.rows.set(id, { ...persons.rows.get(id)!, note: "Écrit ailleurs" });
      return update(id, change);
    };
    await useCases.people.rename(cam.id, "Camille");
    expect(await useCases.people.get(cam.id)).toMatchObject({
      name: "Camille",
      note: "Écrit ailleurs",
    });
    // Two gestures at once: both are kept.
    persons.update = update;
    await Promise.all([
      useCases.people.edit(cam.id, () => ({ name: "Camille D." })),
      useCases.people.edit(cam.id, () => ({ note: "Ma sœur" })),
    ]);
    expect(await useCases.people.get(cam.id)).toMatchObject({
      name: "Camille D.",
      note: "Ma sœur",
    });
  });

  it("resolves a reference through merges (the survivor), keeping tombstones", async () => {
    const { useCases, persons } = setup();
    const camille = await useCases.people.create({ name: "Camille" });
    const cam = buildPerson({
      name: "Cam",
      mergedIntoId: camille.id,
      deletedAt: "2026-12-13T09:00:00.000Z",
    });
    await persons.upsert(cam);
    expect((await useCases.people.resolve(cam.id))?.id).toBe(camille.id);
    await useCases.people.remove(camille.id);
    expect((await useCases.people.resolve(cam.id))?.deletedAt).not.toBeNull();
    expect(await useCases.people.resolve("0e170000-0000-4000-8000-0000000000ff")).toBeUndefined();
  });
});

describe("merged resolution (data-model § Merge and repair)", () => {
  const a = buildPerson();
  const b = buildPerson({ mergedIntoId: a.id, deletedAt: "2026-12-13T09:00:00.000Z" });
  const c = buildPerson({ mergedIntoId: b.id, deletedAt: "2026-12-13T09:00:00.000Z" });

  it("follows chains, stops at an unknown survivor and after 5 hops", () => {
    const resolve = mergedResolution([a, b, c]);
    expect(resolve(c.id)).toBe(a.id);
    expect(resolve(a.id)).toBe(a.id);
    expect(resolve("unknown")).toBe("unknown");
    const dangling = buildPerson({ mergedIntoId: "9e750000-0000-4000-8000-0000000000ff" });
    expect(mergedResolution([dangling])(dangling.id)).toBe("9e750000-0000-4000-8000-0000000000ff");
    const chain = Array.from({ length: 8 }, () => buildPerson());
    chain.forEach((person, index) => {
      if (index > 0) person.mergedIntoId = chain[index - 1]!.id;
    });
    expect(canonicalId(chain[7]!.id, new Map(chain.map((p) => [p.id, p])))).toBe(chain[2]!.id);
  });

  it("resolves a cycle to its smallest id on every device", () => {
    const x = buildPerson({ id: "9e750000-0000-4000-8000-00000000000a" });
    const y = buildPerson({ id: "9e750000-0000-4000-8000-00000000000b" });
    x.mergedIntoId = y.id;
    y.mergedIntoId = x.id;
    expect(mergedResolution([x, y])(x.id)).toBe(x.id);
    expect(mergedResolution([y, x])(y.id)).toBe(x.id);
  });
});
