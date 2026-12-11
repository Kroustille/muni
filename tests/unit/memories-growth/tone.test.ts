import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/** 009 / 015 FR-025: no guilt, no comparison, no streak loss in memories & progression copy. */
const DENY_LIST = ["retard", "échec", "raté", "perdu", "série perdue", "classement", "classé"];

/** 019 FR-035: sport copy never pushes through guilt either. */
const FITNESS_DENY_LIST = [...DENY_LIST, "dois", "manqué", "pas assez", "honte"];

const catalog = fr as Record<string, string>;

const keys = Object.keys(fr).filter(
  (key) => key.startsWith("memories.") || key.startsWith("progression."),
);

const fitnessKeys = Object.keys(fr).filter((key) => key.startsWith("fitness."));

/** The denied words `text` contains. */
function toneViolations(text: string, denyList: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return denyList.filter((word) => lower.includes(word));
}

describe("memories & progression copy tone", () => {
  it("defines memories and progression keys", () => {
    expect(keys.length).toBeGreaterThan(0);
  });

  it.each(keys)("%s avoids guilt and comparison words", (key) => {
    expect(toneViolations(catalog[key]!, DENY_LIST), `"${key}"`).toEqual([]);
  });
});

describe("fitness copy tone (019 FR-035)", () => {
  it("defines fitness keys, suggestions included", () => {
    expect(fitnessKeys.length).toBeGreaterThan(0);
    expect(fitnessKeys.some((key) => key.startsWith("fitness.suggest."))).toBe(true);
  });

  it.each(fitnessKeys)("%s avoids guilt and pressure words", (key) => {
    expect(toneViolations(catalog[key]!, FITNESS_DENY_LIST), `"${key}"`).toEqual([]);
  });

  it.each([
    ["Tu dois ajouter du poids.", "dois"],
    ["Séance manquée hier.", "manqué"],
    ["Pas assez de répétitions.", "pas assez"],
    ["Pas de honte à alléger.", "honte"],
    ["Encore un échec.", "échec"],
  ])("catches a seeded bad string: %s", (text, word) => {
    expect(toneViolations(text, FITNESS_DENY_LIST)).toContain(word);
  });
});
