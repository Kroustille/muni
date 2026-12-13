import { describe, expect, it } from "vitest";

import {
  achievementToWire,
  mergeAchievement,
  achievementWireSchema,
  validateAchievement,
  wireToAchievement,
} from "@/domain/achievement";
import { buildAchievement } from "./fixtures";

const TODAY = "2026-11-11";

describe("achievement domain", () => {
  it("accepts auto achievements with rule and threshold", () => {
    expect(validateAchievement(buildAchievement(), TODAY)).toBeNull();
  });

  it("requires rule and threshold for auto achievements", () => {
    expect(validateAchievement(buildAchievement({ ruleId: null }), TODAY)).toMatch(/rule/);
    expect(validateAchievement(buildAchievement({ threshold: null }), TODAY)).toMatch(/rule/);
  });

  it("accepts manual achievements without a rule", () => {
    expect(
      validateAchievement(
        buildAchievement({ origin: "manual", ruleId: null, ruleVersion: null, threshold: null }),
        TODAY,
      ),
    ).toBeNull();
  });

  it("rejects future earned dates and blank titles", () => {
    expect(validateAchievement(buildAchievement({ earnedOn: "2026-11-12" }), TODAY)).toMatch(
      /future/,
    );
    expect(validateAchievement(buildAchievement({ title: "" }), TODAY)).toMatch(/title/);
  });

  it("links people and places, at most 20 (017)", () => {
    const link = (kind: "person" | "place", index: number) => ({
      kind,
      id: `9e750000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    });
    const twenty = Array.from({ length: 20 }, (_, index) => link("person", index));
    const manual = { origin: "manual" as const, ruleId: null, ruleVersion: null, threshold: null };
    expect(
      validateAchievement(
        buildAchievement({ ...manual, links: [link("place", 1), ...twenty.slice(1)] }),
        TODAY,
      ),
    ).toBeNull();
    const wire = achievementToWire(buildAchievement({ ...manual, links: twenty }));
    expect(achievementWireSchema.safeParse(wire).success).toBe(true);
    expect(
      achievementWireSchema.safeParse({ ...wire, links: [...twenty, link("person", 99)] }).success,
    ).toBe(false);
    expect(
      validateAchievement(
        buildAchievement({ ...manual, links: [...twenty, link("place", 99)] }),
        TODAY,
      ),
    ).toMatch(/links/);
  });

  it("round-trips and keeps celebratedAt once set", () => {
    const achievement = buildAchievement({ fieldsUpdatedAt: { celebratedAt: "1-0-a" } });
    expect(wireToAchievement(achievementToWire(achievement))).toEqual(achievement);

    const local = achievementToWire(achievement);
    const remote = achievementToWire({
      ...achievement,
      celebratedAt: "2026-11-11T09:00:00.000Z",
      fieldsUpdatedAt: { celebratedAt: "2-0-b" },
    });
    expect(mergeAchievement(local, remote).celebrated_at).toBe("2026-11-11T09:00:00.000Z");
  });
});
