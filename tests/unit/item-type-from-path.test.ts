import { describe, expect, it } from "vitest";

import {
  chipFromPreset,
  itemTypeFromPath,
  quickAddChipFromPath,
} from "@/components/quick-add/item-type-from-path";

describe("itemTypeFromPath", () => {
  it("maps typed list routes", () => {
    expect(itemTypeFromPath("/lists/shopping")).toBe("shopping");
    expect(itemTypeFromPath("/lists/books")).toBe("book");
    expect(itemTypeFromPath("/music/tracks")).toBe("music_track");
  });

  it("returns null elsewhere", () => {
    expect(itemTypeFromPath("/")).toBeNull();
    expect(itemTypeFromPath("/search")).toBeNull();
    expect(itemTypeFromPath("/items/abc")).toBeNull();
  });
});

describe("quick-add chip presets (FR-024)", () => {
  it("presets the typed list's chip, music lists to Musique", () => {
    expect(quickAddChipFromPath("/lists/books")).toBe("book");
    expect(quickAddChipFromPath("/lists/shopping")).toBe("shopping");
    expect(quickAddChipFromPath("/music/artists")).toBe("music");
    expect(quickAddChipFromPath("/music/tracks")).toBe("music");
  });

  it("presets Souvenir on the Souvenirs and Progression screens and Tout elsewhere", () => {
    expect(quickAddChipFromPath("/souvenirs")).toBe("souvenir");
    expect(quickAddChipFromPath("/souvenirs/liste")).toBe("souvenir");
    expect(quickAddChipFromPath("/souvenirsx")).toBe("all");
    // Owner 2026-12-13: Objectifs and Réalisations live under the same slot.
    expect(quickAddChipFromPath("/progression")).toBe("souvenir");
    expect(quickAddChipFromPath("/progression/realisations")).toBe("souvenir");
    expect(quickAddChipFromPath("/progression/objectifs/abc")).toBe("souvenir");
    expect(quickAddChipFromPath("/progressionx")).toBe("all");
    expect(quickAddChipFromPath("/")).toBe("all");
    expect(quickAddChipFromPath("/library")).toBe("all");
  });

  it("maps item types and chips given to openQuickAdd", () => {
    expect(chipFromPreset("music_track")).toBe("music");
    expect(chipFromPreset("book")).toBe("book");
    expect(chipFromPreset("souvenir")).toBe("souvenir");
  });
});
