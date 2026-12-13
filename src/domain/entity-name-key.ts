/**
 * The key two names of people or places share when they are « the same name » (017 FR-019):
 * trimmed, repeated spaces collapsed, case and accents ignored. « Camille », « camille » and
 * « Camîlle  » share one key. The reconcile groups legacy text by it and derives entity ids from it.
 */
export function entityNameKey(text: string): string {
  return displaySpelling(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** A spelling as shown: trimmed, every run of white space reduced to one space. */
export function displaySpelling(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}
