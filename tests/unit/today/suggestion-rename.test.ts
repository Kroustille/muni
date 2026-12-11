import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/**
 * 021 FR-061 / SC-013: the 014 Aujourd'hui block reads « Une suggestion », so that « idée » only
 * ever names the owner's own ideas.
 */
const messages = fr as Record<string, string>;

describe("014 block renamed « Une suggestion » (021 FR-061)", () => {
  it("keeps no today.idea.* key", () => {
    expect(Object.keys(messages).filter((key) => key.startsWith("today.idea."))).toEqual([]);
  });

  it("titles the block « Une suggestion » and keeps « Plus tard »", () => {
    expect(messages["today.suggestion.title"]).toBe("Une suggestion");
    expect(messages["today.suggestion.later"]).toBe("Plus tard");
  });

  it("no longer says « idée » in the suggestions intro", () => {
    expect(messages["suggestions.intro"]?.toLowerCase()).not.toContain("idée");
  });

  it("renames the component and its test ids", () => {
    const source = readFileSync(
      join(process.cwd(), "src/components/today/suggestion-card.tsx"),
      "utf8",
    );
    expect(source).toContain("export function SuggestionCard");
    expect(source).toContain('data-testid="today-suggestion"');
    expect(source).toContain('data-testid="today-suggestion-subject"');
    expect(source).not.toContain("today-idea");
  });
});
