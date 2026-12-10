/** `tt` and 7 to 9 digits (8 today; 9 leaves room to grow). */
const IMDB_ID_PATTERN = /^tt\d{7,9}$/;

export function isValidImdbId(value: string): boolean {
  return IMDB_ID_PATTERN.test(value.trim());
}

export function normalizeImdbId(value: string): string {
  const trimmed = value.trim();
  if (!isValidImdbId(trimmed)) {
    throw new Error("invalid IMDb id");
  }
  return trimmed;
}
