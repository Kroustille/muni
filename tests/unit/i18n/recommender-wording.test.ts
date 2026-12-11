import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { newItem, type Item, type NewItemInput } from "@/domain/item";
import { recommendedByLabel, recommenderLabel } from "@/components/fields/labels";
import { informationRows } from "@/components/items/item-read-model";
import { formatRowMeta } from "@/components/rows/row-parts";
import fr from "@/i18n/fr.json";

/** SC-017 / FR-039: « Conseillé par » on every type, through the shared helpers only. */

const CTX = { todayKey: "2026-12-10", timeZone: "Europe/Paris" };

function make(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  return newItem({
    id: "00000000-0000-4000-8000-000000000a17",
    title: "Titre",
    createdAt: "2026-11-01T10:00:00.000Z",
    recommendedBy: "Camille",
    ...input,
  });
}

describe("« Conseillé par » wording", () => {
  it("leaves no « Recommandé par » in fr.json", () => {
    const offenders = Object.entries(fr).filter(([, value]) => /Recommandé par/i.test(value));
    expect(offenders).toEqual([]);
  });

  it("keeps the wording out of the e2e files: they read it through the helpers (T1846)", () => {
    const dir = join(process.cwd(), "tests/e2e");
    const offenders = readdirSync(dir)
      .filter((name) => name.endsWith(".ts"))
      .filter((name) => /(Recommandé|Conseillé) par/i.test(readFileSync(join(dir, name), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("labels the field and the meta line « Conseillé par »", () => {
    expect(fr["field.recommendedBy"]).toBe("Conseillé par");
    expect(fr["list.meta.recommendedBy"]).toBe("Conseillé par {name}");
  });

  it("reads the label and the name through the helpers", () => {
    expect(recommendedByLabel()).toBe("Conseillé par");
    expect(recommenderLabel("Camille")).toBe("Conseillé par Camille");
    expect(recommenderLabel("{name} $& Léa")).toBe("Conseillé par {name} $& Léa");
  });

  it("formats a list meta part with the helper", () => {
    expect(formatRowMeta([{ kind: "recommendedBy", name: "Camille" }], "2026-12-10")).toBe(
      "Conseillé par Camille",
    );
  });

  it.each([
    ["a film", { type: "movie", mediaKind: "film" }],
    ["an artist", { type: "music_artist" }],
    ["a track", { type: "music_track", artist: "Daft Punk" }],
  ] as const)("labels the Informations row of %s « Conseillé par »", (_, input) => {
    const rows = informationRows(make(input as never), CTX);
    expect(rows.find((row) => row.key === "recommendedBy")).toEqual({
      key: "recommendedBy",
      label: "Conseillé par",
      value: "Camille",
    });
  });
});
