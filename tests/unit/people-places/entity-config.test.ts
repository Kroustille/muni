import { describe, expect, it } from "vitest";

import {
  entityErrorKey,
  initialsOf,
  PERSON_CONFIG,
  PLACE_CONFIG,
} from "@/components/people-places/entity-config";

describe("initialsOf (initials tile, 017 ui-routes)", () => {
  it.each([
    ["Camille", "C"],
    ["Camille Durand", "CD"],
    ["léa", "L"],
    ["Jean-Pierre Martin", "JP"],
    ["  Mamie   Jo  ", "MJ"],
    ["Élodie", "É"],
    ["L'Atelier du coin", "LA"],
    ["« Papa »", "P"],
    ["", "?"],
  ])("%s → %s", (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe("entity configs", () => {
  it("routes people and places to their own pages", () => {
    expect(PERSON_CONFIG.href("abc")).toBe("/people/abc");
    expect(PLACE_CONFIG.href("abc")).toBe("/places/abc");
    expect([PERSON_CONFIG.listHref, PLACE_CONFIG.listHref]).toEqual(["/people", "/places"]);
  });

  it("says each error in French, with the kind's own name limit", () => {
    expect(entityErrorKey(PERSON_CONFIG, "name_too_long")).toBe("people.error.name_too_long");
    expect(entityErrorKey(PLACE_CONFIG, "name_too_long")).toBe("places.error.name_too_long");
    expect(entityErrorKey(PLACE_CONFIG, "name_required")).toBe("people.error.name_required");
    expect(entityErrorKey(PERSON_CONFIG, "save_failed")).toBe("people.error.generic");
  });

  it("gives a place no role groups", () => {
    expect(Object.keys(PLACE_CONFIG.groupKeys)).not.toContain("recommended_by");
    expect(Object.keys(PLACE_CONFIG.groupKeys)).not.toContain("loaned_to");
  });
});
