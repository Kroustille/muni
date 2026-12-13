import { describe, expect, it } from "vitest";

import { createLinkSearch } from "@/application/links/link-search";
import { searchPeoplePlaces } from "@/application/people-places/people-search";
import { buildPerson, buildPlace } from "./fixtures";

const elodie = buildPerson({ name: "Élodie" });
const lodie = buildPerson({ name: "Mélodie" });
const gone = buildPerson({ name: "Elodie B.", deletedAt: "2026-12-01T00:00:00.000Z" });
const merged = buildPerson({
  name: "Élo",
  mergedIntoId: elodie.id,
  deletedAt: "2026-12-01T00:00:00.000Z",
});
const paris = buildPlace({ name: "Paris" });
const persons = [lodie, elodie, gone, merged];
const places = [paris];

describe("global search: people and places (FR-021)", () => {
  it("finds names ignoring case and accents, exact and prefix matches first", () => {
    const result = searchPeoplePlaces("elodie", { persons, places });
    expect(result.people.map((person) => person.name)).toEqual(["Élodie", "Mélodie"]);
    expect(result.places).toEqual([]);
    expect(searchPeoplePlaces("PAR", { persons, places }).places).toEqual([paris]);
  });

  it("ignores blank queries and deleted rows", () => {
    expect(searchPeoplePlaces("  ", { persons, places })).toEqual({ people: [], places: [] });
    expect(searchPeoplePlaces("B.", { persons, places }).people).toEqual([]);
  });

  it("answers in under 100 ms with 500 people (SC-006)", () => {
    const many = Array.from({ length: 500 }, (_, index) =>
      buildPerson({ name: `Personne ${index}` }),
    );
    const started = performance.now();
    searchPeoplePlaces("personne 4", { persons: many, places });
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe("LinkPicker search: people and places (FR-022)", () => {
  const search = createLinkSearch({
    people: { list: async () => persons },
    places: { list: async () => places },
  });

  it("offers live people and places, the exact name first", async () => {
    const found = await search.search("élodie", ["person", "place"]);
    expect(found.map((candidate) => [candidate.ref.kind, candidate.summary.title])).toEqual([
      ["person", "Élodie"],
      ["person", "Mélodie"],
    ]);
    const all = await search.search("", ["person", "place"]);
    expect(all.map((candidate) => candidate.summary.title)).toEqual(["Élodie", "Mélodie", "Paris"]);
  });
});
