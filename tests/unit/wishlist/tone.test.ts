import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";

/**
 * 018 tone: the wishlist and its share link speak calmly, with « tu » (015 FR-025). Visitors of
 * the public page are spoken to with « tu » too.
 */
const DENY_LIST = ["retard", "échec", "raté", "perdu"];

const catalog = fr as Record<string, string>;

const keys = Object.keys(catalog).filter(
  (key) =>
    key.startsWith("books.wishlist.") ||
    key.startsWith("wishlist.") ||
    key.startsWith("settings.wishlist."),
);

function toneViolations(text: string): string[] {
  const lower = text.toLowerCase();
  const words = DENY_LIST.filter((word) => lower.includes(word));
  if (/(^|[^\p{L}])vous([^\p{L}]|$)/u.test(lower)) words.push("vous");
  return words;
}

describe("wishlist copy tone (018)", () => {
  it("covers the tab, the share sheet, the public page and Réglages", () => {
    for (const prefix of [
      "books.wishlist.",
      "wishlist.share.",
      "wishlist.public.",
      "settings.wishlist.",
    ]) {
      expect(
        keys.some((key) => key.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it.each(keys)("%s stays calm and says « tu »", (key) => {
    expect(toneViolations(catalog[key]!), `"${key}"`).toEqual([]);
  });

  it.each([
    ["Vous avez reçu une liste.", "vous"],
    ["Lien perdu.", "perdu"],
    ["Échec du partage.", "échec"],
    ["Encore en retard.", "retard"],
  ])("catches a seeded bad string: %s", (text, word) => {
    expect(toneViolations(text)).toContain(word);
  });

  it("does not take « vous » inside another word", () => {
    expect(toneViolations("Nous trouvons des livres.")).toEqual([]);
  });
});
