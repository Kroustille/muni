import { describe, expect, it, vi } from "vitest";

import {
  EMPTY_PERSON_VALUE,
  personFieldMatches,
  personValueOf,
  resolvePersonValue,
} from "@/application/people-places/person-field-value";
import { buildPerson } from "./fixtures";

describe("PersonField value (017 research R17)", () => {
  it("starts from the person an item holds, or empty", () => {
    const camille = buildPerson();
    expect(personValueOf(camille.id, [camille])).toEqual({ personId: camille.id, name: "Camille" });
    expect(personValueOf(null, [camille])).toEqual(EMPTY_PERSON_VALUE);
  });

  it("keeps an unknown id (not synced yet) with an empty name", () => {
    expect(personValueOf("missing", [])).toEqual({ personId: "missing", name: "" });
  });

  it("resolves a picked person to its id without writing", async () => {
    const findOrCreate = vi.fn();
    expect(await resolvePersonValue({ personId: "p1", name: "Camille" }, { findOrCreate })).toBe(
      "p1",
    );
    expect(findOrCreate).not.toHaveBeenCalled();
  });

  it("resolves typed text on save: same name → that person, else a new one", async () => {
    const findOrCreate = vi.fn(async (name: string) => ({ id: `id:${name}` }));
    expect(await resolvePersonValue({ personId: null, name: " Léa " }, { findOrCreate })).toBe(
      "id:Léa",
    );
    expect(findOrCreate).toHaveBeenCalledWith("Léa");
  });

  it("clears to null when empty", async () => {
    const findOrCreate = vi.fn();
    expect(await resolvePersonValue({ personId: null, name: "  " }, { findOrCreate })).toBeNull();
    expect(findOrCreate).not.toHaveBeenCalled();
  });
});

describe("personFieldMatches", () => {
  const people = ["Camille", "Camille Durand", "Papa", "Cécile"].map((name) =>
    buildPerson({ name }),
  );

  it("proposes matching names, exact first, and « Nouvelle personne » unless one is exact", () => {
    const camille = personFieldMatches(people, "camille");
    expect(camille.people.map((person) => person.name)).toEqual(["Camille", "Camille Durand"]);
    expect(camille.create).toBeNull();

    const cam = personFieldMatches(people, "Cam");
    expect(cam.create).toBe("Cam");

    expect(personFieldMatches(people, "cecile").people.map((person) => person.name)).toEqual([
      "Cécile",
    ]);
  });

  it("offers nothing on an empty query and caps the list", () => {
    expect(personFieldMatches(people, "  ")).toEqual({ people: [], create: null });
    const many = Array.from({ length: 12 }, (_, index) => buildPerson({ name: `Ami ${index}` }));
    expect(personFieldMatches(many, "ami").people).toHaveLength(6);
  });

  it("leaves out the people already picked", () => {
    const picked = new Set([people[0]!.id]);
    expect(
      personFieldMatches(people, "camille", picked).people.map((person) => person.name),
    ).toEqual(["Camille Durand"]);
  });
});
