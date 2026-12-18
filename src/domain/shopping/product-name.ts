import { entityNameKey } from "../entity-name-key";

/**
 * The key two product names share when they are « the same product » (025 Interpretation): case,
 * accents and spaces ignored as in `entityNameKey`, « œ » read as « oe » and « æ » as « ae »,
 * typographic apostrophes as « ' », hyphens and underscores as spaces, and each word's plural
 * reduced by dropping **one** trailing « s » or « x ».
 *
 * A deterministic key, not linguistics: « jus » becomes « ju » on both sides, so it still matches.
 * Irregular plurals are listed as forms in the catalog.
 */
export function productNameKey(name: string): string {
  const spelled = name
    .replace(/[œŒ]/gu, "oe")
    .replace(/[æÆ]/gu, "ae")
    .replace(/[’‘ʼ]/gu, "'")
    .replace(/[-_‐‑–—]/gu, " ");
  return entityNameKey(spelled)
    .split(" ")
    .map((word) => (word.length > 1 ? word.replace(/[sx]$/u, "") : word))
    .join(" ");
}

/** The key's words, also split on apostrophes (« lait d'avoine » → « lait », « d », « avoine »). */
export function productNameTokens(name: string): string[] {
  return productNameKey(name)
    .split(/[ ']/u)
    .filter((token) => token !== "");
}
