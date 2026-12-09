import { describe, expect, it } from "vitest";

import {
  achievementErrorMessage,
  achievementHref,
  achievementOriginLabel,
  groupAchievementsByYear,
} from "@/components/progression/achievement-format";
import { buildAchievement } from "./fixtures";

describe("réalisation format", () => {
  it("names the origin calmly", () => {
    expect(achievementOriginLabel({ origin: "auto" })).toBe("Notée par Muni");
    expect(achievementOriginLabel({ origin: "manual" })).toBe("Ajoutée par toi");
  });

  it("says what to do when a save fails", () => {
    expect(achievementErrorMessage("title_required")).toBe("Le titre est obligatoire.");
    expect(achievementErrorMessage("future_date")).toBe(
      "Une réalisation se date au plus tard aujourd'hui.",
    );
    expect(achievementErrorMessage("invalid_link")).toBe(
      "Les courses ne se relient pas à une réalisation.",
    );
  });

  it("opens the detail page", () => {
    expect(achievementHref("a1")).toBe("/progression/realisations/a1");
  });

  it("groups consecutive réalisations by year, keeping their order", () => {
    const rows = [
      buildAchievement({ id: "a", earnedOn: "2026-11-02" }),
      buildAchievement({ id: "b", earnedOn: "2026-01-10" }),
      buildAchievement({ id: "c", earnedOn: "2024-05-01" }),
    ];
    expect(
      groupAchievementsByYear(rows).map((group) => [
        group.year,
        group.achievements.map((row) => row.id),
      ]),
    ).toEqual([
      ["2026", ["a", "b"]],
      ["2024", ["c"]],
    ]);
  });
});
