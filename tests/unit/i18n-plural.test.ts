import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";
import { frPluralCategory, tPlural } from "@/i18n";

const catalog: Record<string, string> = fr;

describe("frPluralCategory", () => {
  it("treats 0 and 1 as singular, like French", () => {
    expect([0, 1, 1.5, 2, 7, 21].map(frPluralCategory)).toEqual([
      "one",
      "one",
      "one",
      "other",
      "other",
      "other",
    ]);
  });
});

describe("tPlural()", () => {
  it("picks _one / _other and fills {count}", () => {
    expect(tPlural("fitness.homeCard.weekDone", 0)).toBe("0 séance cette semaine");
    expect(tPlural("recap.homeTeaser.count", 1)).toBe("1 activité cette semaine");
    expect(tPlural("recap.homeTeaser.count", 7)).toBe("7 activités cette semaine");
    expect(tPlural("books.insights.streak", 1)).toBe("Série actuelle : 1 jour");
    expect(tPlural("books.insights.review.longestStreak", 3)).toBe("Plus longue série : 3 jours");
  });

  it("fills extra placeholders", () => {
    expect(tPlural("movies.insights.finishedInYear", 1, { year: 2026 })).toBe("1 vu en 2026");
    expect(tPlural("movies.insights.finishedInYear", 4, { year: 2026 })).toBe("4 vus en 2026");
  });
});

describe("plural keys in fr.json", () => {
  it("come in _one / _other pairs", () => {
    const unpaired = Object.keys(catalog).filter((key) => {
      const match = /^(.*)_(one|other)$/.exec(key);
      if (match === null) return false;
      const sibling = `${match[1]}_${match[2] === "one" ? "other" : "one"}`;
      return !(sibling in catalog);
    });
    expect(unpaired).toEqual([]);
  });

  it("leave no lazy “(s)” plural on a counted message", () => {
    const lazy = Object.entries(catalog)
      .filter(([, value]) => /\{(count|done)\}/.test(value) && /\(s\)|\(x\)|\(e\)s/.test(value))
      .map(([key]) => key);
    expect(lazy).toEqual([]);
  });
});
