import { describe, expect, it } from "vitest";

import { ACHIEVEMENT_RULES } from "@/application/memories-growth/achievement-rules";
import { achievementTitle } from "@/composition/achievement-titles";
import fr from "@/i18n/fr.json";

const rule = (id: string) => ACHIEVEMENT_RULES.find((candidate) => candidate.ruleId === id)!;

describe("auto réalisation titles", () => {
  it("has a singular and a plural title for every rule", () => {
    const keys = Object.keys(fr);
    for (const r of ACHIEVEMENT_RULES) {
      expect(keys, r.titleKey).toContain(`${r.titleKey}_one`);
      expect(keys, r.titleKey).toContain(`${r.titleKey}_other`);
    }
  });

  it("says « Premier… » for the first, then counts", () => {
    expect(achievementTitle(rule("books_read"), 1)).toBe("Premier livre lu");
    expect(achievementTitle(rule("books_read"), 10)).toBe("10 livres lus");
    expect(achievementTitle(rule("movies_watched"), 1)).toBe("Premier film vu");
    expect(achievementTitle(rule("recipes_cooked"), 25)).toBe("25 recettes cuisinées");
    expect(achievementTitle(rule("souvenirs_added"), 1)).toBe("Premier souvenir noté");
    expect(achievementTitle(rule("goals_completed"), 5)).toBe("5 objectifs atteints");
  });

  it("names the code project réalisations (020 FR-028)", () => {
    expect(achievementTitle(rule("code_projects_added"), 1)).toBe("Premier projet de code noté");
    expect(achievementTitle(rule("code_progress_days"), 10)).toBe("10 jours de code");
    expect(achievementTitle(rule("code_progress_days"), 500)).toBe("500 jours de code");
  });

  it("fits the 200-character title limit at every threshold", () => {
    for (const r of ACHIEVEMENT_RULES) {
      for (const threshold of r.thresholds) {
        const title = achievementTitle(r, threshold);
        expect(title.length).toBeGreaterThan(0);
        expect(title.length).toBeLessThanOrEqual(200);
      }
    }
  });
});
