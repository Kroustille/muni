import { describe, expect, it } from "vitest";

import { knownFieldStamps } from "@/domain/wire-tolerance";

/**
 * Tolerant readers (019 R13, 022 R17): a row pulled from a later server keeps only the stamps of
 * the fields this version knows, so its next push never claims a stamp for a value it dropped.
 */
describe("knownFieldStamps", () => {
  const known: ReadonlySet<string> = new Set(["title", "status", "deletedAt"]);

  it("drops the stamps of fields this version does not know", () => {
    expect(
      knownFieldStamps({ title: "1-0-a", stage: "2-0-a", releasedOn: "2-0-a" }, known),
    ).toEqual({ title: "1-0-a" });
  });

  it("keeps every known stamp as it is", () => {
    const stamps = { title: "1-0-a", status: "2-0-b", deletedAt: "3-1-a" };
    expect(knownFieldStamps(stamps, known)).toEqual(stamps);
  });

  it("returns an empty map for an empty map, and does not touch its input", () => {
    expect(knownFieldStamps({}, known)).toEqual({});
    const stamps = { title: "1-0-a", stage: "2-0-a" };
    knownFieldStamps(stamps, known);
    expect(stamps).toEqual({ title: "1-0-a", stage: "2-0-a" });
  });

  it("drops everything when no field is known", () => {
    expect(knownFieldStamps({ title: "1-0-a" }, new Set())).toEqual({});
  });
});
