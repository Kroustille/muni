import { afterEach, describe, expect, it, vi } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import {
  celebrationHref,
  celebrationLine,
  celebrationTitle,
} from "@/components/celebration/celebration-copy";
import {
  __resetSheetStackForTests,
  popSheet,
  pushSheet,
  subscribeSheetStack,
} from "@/components/ui/sheet-stack";
import fr from "@/i18n/fr.json";

const base: Celebration = {
  key: "book_read:1",
  kind: "book_read",
  title: "L'Anomalie",
  target: { kind: "item", id: "1" },
  line: null,
};

describe("celebration copy (« tu », warm, short)", () => {
  it("names the moment in one sentence", () => {
    expect(celebrationTitle(base)).toBe("Bravo, « L'Anomalie » rejoint tes livres lus.");
    expect(celebrationTitle({ ...base, kind: "film_watched", title: "Perfect Days" })).toBe(
      "« Perfect Days » rejoint tes films vus.",
    );
    expect(celebrationTitle({ ...base, kind: "series_finished", title: "Dix pour cent" })).toBe(
      "Série terminée : Dix pour cent.",
    );
    expect(celebrationTitle({ ...base, kind: "goal_reached", title: "20 livres en 2026" })).toBe(
      "Objectif atteint : 20 livres en 2026.",
    );
    expect(celebrationTitle({ ...base, kind: "achievement_earned", title: "10 livres lus" })).toBe(
      "Nouvelle réalisation : 10 livres lus.",
    );
  });

  it("never doubles the final punctuation of a title", () => {
    expect(celebrationTitle({ ...base, kind: "series_finished", title: "Qui a tué Laura ?" })).toBe(
      "Série terminée : Qui a tué Laura ?",
    );
  });

  it("year line: « Ton 18e livre de l'année. »", () => {
    expect(celebrationLine({ kind: "year_count", domain: "book", count: 18 })).toBe(
      "Ton 18e livre de l'année.",
    );
    expect(celebrationLine({ kind: "year_count", domain: "book", count: 1 })).toBe(
      "Ton premier livre de l'année.",
    );
    expect(celebrationLine({ kind: "year_count", domain: "film", count: 2 })).toBe(
      "Ton 2e film de l'année.",
    );
    expect(celebrationLine({ kind: "year_count", domain: "series", count: 1 })).toBe(
      "Ta première série de l'année.",
    );
    expect(celebrationLine({ kind: "year_count", domain: "series", count: 3 })).toBe(
      "Ta 3e série de l'année.",
    );
    expect(celebrationLine({ kind: "year_count", domain: "book", count: 0 })).toBeNull();
    expect(celebrationLine(null)).toBeNull();
  });

  it("goal line with real plurals", () => {
    expect(
      celebrationLine({ kind: "year_goal_reached", domain: "book", target: 20, year: 2026 }),
    ).toBe("Objectif atteint : 20 livres en 2026.");
    expect(
      celebrationLine({ kind: "year_goal_reached", domain: "book", target: 1, year: 2026 }),
    ).toBe("Objectif atteint : 1 livre en 2026.");
    expect(
      celebrationLine({ kind: "year_goal_reached", domain: "movie", target: 12, year: 2026 }),
    ).toBe("Objectif atteint : 12 films et séries en 2026.");
  });

  it("a tap opens the item, the réalisation, or the goal", () => {
    expect(celebrationHref(base)).toBe("/items/1");
    expect(
      celebrationHref({ ...base, kind: "goal_reached", target: { kind: "goal", id: "g" } }),
    ).toBe("/progression/objectifs/g");
    expect(
      celebrationHref({
        ...base,
        kind: "achievement_earned",
        target: { kind: "achievement", id: "a1" },
      }),
    ).toBe("/progression/realisations/a1");
  });

  it("stays calm: no gamification, guilt or « vous », one exclamation mark at most", () => {
    const entries = Object.entries(fr).filter(([key]) => key.startsWith("celebration."));
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, text] of entries) {
      const lower = text.toLowerCase();
      for (const word of ["points", "niveau", "série perdue", "classement", "retard", "échec"]) {
        expect(lower, `${key} contains « ${word} »`).not.toContain(word);
      }
      expect(lower, key).not.toMatch(/\b(vous|votre|vos)\b/u);
      expect((text.match(/!/gu) ?? []).length, key).toBeLessThanOrEqual(1);
    }
  });
});

describe("sheet stack subscription (celebrations wait while a sheet is open)", () => {
  afterEach(() => __resetSheetStackForTests());

  it("notifies on open and close only", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSheetStack(listener);
    pushSheet("a");
    pushSheet("a");
    popSheet("a");
    popSheet("a");
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    pushSheet("b");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
