import { describe, expect, it } from "vitest";

import { resurfacingHeading } from "@/components/today/idea-resurfacing-copy";

/** 021 FR-039: « {Il y a …}, tu as noté… », the examples of contracts/resurfacing-rule.md § Copy. */

describe("resurfacingHeading", () => {
  const today = "2026-12-10";
  it.each([
    ["2026-11-17", "Il y a 3 semaines, tu as noté…"],
    ["2026-11-10", "Il y a un mois, tu as noté…"],
    ["2026-07-01", "Il y a 5 mois, tu as noté…"],
    ["2025-12-10", "Il y a 1 an, tu as noté…"],
  ])("noted %s reads « %s »", (notedOn, expected) => {
    expect(resurfacingHeading({ notedOn, today })).toBe(expected);
  });
});
