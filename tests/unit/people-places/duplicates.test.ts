import { describe, expect, it } from "vitest";

import { possibleDuplicates } from "@/application/people-places/duplicates";
import { buildPerson, buildPlace } from "./fixtures";

/** 017 US4 (T1735): « Doublon possible » on names equal ignoring case, accents and spaces. */
describe("possible duplicates (FR-016)", () => {
  it("pairs names equal ignoring case, accents and repeated spaces", () => {
    const elodie = buildPerson({ name: "Élodie" });
    const elodie2 = buildPerson({ name: "  elodie " });
    const elo = buildPerson({ name: "Élo" });
    const twins = possibleDuplicates([elodie, elodie2, elo]);
    expect(twins.get(elodie.id)).toEqual([elodie2.id]);
    expect(twins.get(elodie2.id)).toEqual([elodie.id]);
    expect(twins.has(elo.id)).toBe(false);
  });

  it("lists every twin of a name, and ignores deleted rows", () => {
    const a = buildPlace({ name: "Chez mamie" });
    const b = buildPlace({ name: "chez  Mamie" });
    const c = buildPlace({ name: "CHEZ MAMIE" });
    const gone = buildPlace({ name: "Chez mamie", deletedAt: "2026-12-01T10:00:00.000Z" });
    const twins = possibleDuplicates([a, b, c, gone]);
    expect(twins.get(a.id)).toEqual([b.id, c.id]);
    expect(twins.has(gone.id)).toBe(false);
  });

  it("finds none in a tidy list", () => {
    expect(
      possibleDuplicates([buildPerson({ name: "Camille" }), buildPerson({ name: "Léa" })]).size,
    ).toBe(0);
  });
});
