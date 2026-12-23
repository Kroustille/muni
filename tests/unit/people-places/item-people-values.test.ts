import { describe, expect, it, vi } from "vitest";

import { storedPersonValue } from "@/application/people-places/person-field-value";
import type { MusicArtistFieldValues } from "@/components/fields";
import {
  itemToMusicArtistValues,
  peoplePatchFromValues,
  valuesFromItem,
} from "@/components/items/item-detail-shared";
import { buildItem, buildPerson } from "./fixtures";

/**
 * 017 T1728: « Conseillé par » in the edit form is a person. Books and films set theirs on their
 * page (028, `work-edits.test.ts` and `work-sheets.test.ts`).
 */

function directory() {
  const created: string[] = [];
  const findOrCreate = vi.fn(async (name: string) => {
    created.push(name);
    return { id: `9e750000-0000-4000-8000-${String(created.length).padStart(12, "0")}` };
  });
  return { findOrCreate, created };
}

describe("edit form values", () => {
  it("start from the stored person, else the legacy text", () => {
    const camille = buildPerson();
    const known = buildItem({ type: "music_artist", recommendedByPersonId: camille.id });
    expect(itemToMusicArtistValues(known).recommendedBy).toEqual({
      personId: camille.id,
      name: "",
    });
    const legacy = buildItem({ type: "music_artist", recommendedBy: "Léa" });
    expect(itemToMusicArtistValues(legacy).recommendedBy).toEqual({ personId: null, name: "Léa" });
    expect(storedPersonValue(null, null)).toEqual({ personId: null, name: "" });
  });
});

describe("peoplePatchFromValues", () => {
  const artist = buildItem({ type: "music_artist", recommendedBy: "Camille" });
  const recommended = (
    recommendedBy: MusicArtistFieldValues["recommendedBy"],
  ): MusicArtistFieldValues => ({ ...itemToMusicArtistValues(artist), recommendedBy });

  it("keeps a picked person and clears the legacy text", async () => {
    const people = directory();
    const camille = buildPerson();
    const values = recommended({ personId: camille.id, name: "Camille" });
    expect(await peoplePatchFromValues(artist, values, people)).toEqual({
      recommendedByPersonId: camille.id,
      recommendedBy: null,
    });
    expect(people.findOrCreate).not.toHaveBeenCalled();
  });

  it("resolves typed text", async () => {
    const people = directory();
    const values = recommended({ personId: null, name: "Papa" });
    const patch = await peoplePatchFromValues(artist, values, people);
    expect(people.created).toEqual(["Papa"]);
    expect(patch.recommendedByPersonId).toMatch(/1$/);
  });

  it("writes nothing on recipes", async () => {
    const recipe = buildItem({ type: "recipe" });
    expect(await peoplePatchFromValues(recipe, valuesFromItem(recipe), directory())).toEqual({});
  });
});
