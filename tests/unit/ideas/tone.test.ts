import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/**
 * 021 FR-067, SC-013: the Idées copy is calm, says « tu », and never makes the owner feel
 * behind about ideas still open (no guilt, no duty, no « toujours pas »).
 */

const IDEAS_SCOPE = [
  "ideas.",
  "recap.ideas.",
  "quickAdd.idea",
  "today.capture.",
  "today.suggestion.",
  "celebration.ideaRealized",
  "progression.achievement.rule.ideas_realized",
];

const DENY_LIST = [
  "retard",
  "échec",
  "raté",
  "perdu",
  "dois",
  "devrais",
  "il faut",
  "manqué",
  "honte",
  "trop tard",
  "toujours pas",
  "pas encore",
  "jamais",
  "abandonn",
  "oublié",
  "vous",
  "votre",
  "!",
];

const catalog = fr as Record<string, string>;
const keys = Object.keys(catalog).filter((key) =>
  IDEAS_SCOPE.some((prefix) => key.startsWith(prefix)),
);

function toneViolations(text: string): string[] {
  const lower = text.toLowerCase();
  return DENY_LIST.filter((word) => lower.includes(word));
}

describe("Idées copy tone (021 FR-067)", () => {
  it("covers every scope", () => {
    for (const prefix of IDEAS_SCOPE) {
      expect(
        keys.some((key) => key.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it.each(keys)("%s is calm, says « tu », and never scolds", (key) => {
    expect(toneViolations(catalog[key]!), `"${key}": ${catalog[key]}`).toEqual([]);
  });

  it.each([
    ["Tu n'as toujours pas réalisé cette idée.", "toujours pas"],
    ["Vous avez noté une idée.", "vous"],
    ["Il faut t'y mettre !", "il faut"],
    ["Une idée oubliée depuis un mois.", "oublié"],
  ])("catches a seeded bad string: %s", (text, word) => {
    expect(toneViolations(text)).toContain(word);
  });
});
