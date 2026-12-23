import { describe, expect, it } from "vitest";

import { personFieldMatches } from "@/application/people-places/person-field-value";
import { buildPerson } from "./fixtures";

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
