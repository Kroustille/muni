import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/**
 * 016 copy audit (T1616, FR-016–FR-018, SC-008) over the whole catalogue: Muni says « tu »,
 * counts with real plurals, and never shows an ISO date.
 */
const catalog: Record<string, string> = fr;
const entries = Object.entries(catalog);

const offenders = (test: (value: string) => boolean) =>
  entries.filter(([, value]) => test(value)).map(([key, value]) => `${key}: ${value}`);

describe("copy audit (016)", () => {
  it("speaks with « tu »: no « vous », « votre » or « vos »", () => {
    expect(offenders((value) => /\b(vous|votre|vos)\b/iu.test(value))).toEqual([]);
  });

  it("has no lazy plural like « (s) », « (x) » or « (e)s »", () => {
    expect(offenders((value) => /\((s|x|e|es)\)/u.test(value))).toEqual([]);
  });

  it("gives every plural key both its _one and _other form", () => {
    const missing = Object.keys(catalog).flatMap((key) => {
      const match = /^(.*)_(one|other)$/u.exec(key);
      if (match === null) return [];
      const sibling = `${match[1]}_${match[2] === "one" ? "other" : "one"}`;
      return sibling in catalog ? [] : [sibling];
    });
    expect(missing).toEqual([]);
  });

  it("writes no ISO date (dates go through src/i18n/format.ts)", () => {
    expect(offenders((value) => /\b\d{4}-\d{2}-\d{2}\b/u.test(value))).toEqual([]);
  });

  it("fills placeholders by name only: {name}, never positional {0}", () => {
    expect(offenders((value) => /\{\d+\}/u.test(value))).toEqual([]);
  });
});
