import { describe, expect, it } from "vitest";

import { highlightRows } from "@/components/recap/recap-highlights-rows";
import type { MemoriesHighlights } from "@/domain/memories-highlights";

import { buildAchievement, buildSouvenir } from "../memories-growth/fixtures";

describe("highlightRows", () => {
  const highlights: MemoriesHighlights = {
    souvenirs: [
      buildSouvenir({ id: "s1", title: "Pique-nique", occurredOn: "2026-03-08", favourite: true }),
      buildSouvenir({ id: "s2", title: "Concert", occurredOn: "2026-03-01" }),
    ],
    moreSouvenirs: 0,
    achievements: [
      buildAchievement({ id: "a1", title: "Premier livre lu", earnedOn: "2026-03-03" }),
    ],
    goalsCompleted: [{ goalId: "g1", title: "Lire 3 livres", completedOn: "2026-03-30" }],
  };

  it("turns souvenirs into rows that open them, with their day and favourite mark", () => {
    const { souvenirs } = highlightRows(highlights, "2026-03-31");
    expect(souvenirs).toEqual([
      {
        key: "souvenir:s1",
        kind: "souvenir",
        title: "Pique-nique",
        meta: "Souvenir · 8 mars",
        href: "/souvenirs/s1",
        favourite: true,
      },
      {
        key: "souvenir:s2",
        kind: "souvenir",
        title: "Concert",
        meta: "Souvenir · 1er mars",
        href: "/souvenirs/s2",
        favourite: false,
      },
    ]);
  });

  it("follows them with réalisations, then goals reached, each opening its page", () => {
    const { moments } = highlightRows(highlights, "2026-03-31");
    expect(moments.map(({ kind, title, meta, href }) => ({ kind, title, meta, href }))).toEqual([
      {
        kind: "achievement",
        title: "Premier livre lu",
        meta: "Réalisation · 3 mars",
        href: "/progression/realisations/a1",
      },
      {
        kind: "goal",
        title: "Lire 3 livres",
        meta: "Objectif atteint · 30 mars",
        href: "/progression/objectifs/g1",
      },
    ]);
  });

  it("names the year of a récap from another year", () => {
    const { souvenirs } = highlightRows(highlights, "2027-01-04");
    expect(souvenirs[0]?.meta).toBe("Souvenir · 8 mars 2026");
  });
});
