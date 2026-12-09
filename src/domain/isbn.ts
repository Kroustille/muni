const ISBN10_LEN = 10;
const ISBN13_LEN = 13;

/** Hyphen-like characters people paste between ISBN groups (hyphen, en/em dash, minus…). */
const DASHES = "\\-\\u2010-\\u2015\\u2212";

/**
 * A leading "ISBN", "ISBN:", "ISBN-13 :", "ISBN10"… label. The 10/13 is only treated
 * as part of the label when a separator follows it, so "ISBN 1300000007" keeps its digits.
 */
const ISBN_LABEL = new RegExp(
  `^ISBN(?:[\\s${DASHES}]*1[03](?=[\\s${DASHES}:]))?[\\s${DASHES}:]*`,
  "i",
);

/** Separators stripped from typed ISBNs: whitespace (incl. NBSP), zero-width chars, dashes, dots. */
const SEPARATORS = new RegExp(`[\\s\\u200B-\\u200D\\u2060${DASHES}.]`, "g");

/** Compact a typed or pasted ISBN to its bare digits (and X), without validating it. */
function compactIsbn(raw: string): string {
  return raw.trim().replace(ISBN_LABEL, "").replace(SEPARATORS, "").toUpperCase();
}

function isbn13CheckDigit(twelve: string): number {
  let sum = 0;
  for (let i = 0; i < twelve.length; i++) {
    const digit = Number(twelve[i]);
    sum += digit * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

function isValidIsbn13(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false;
  const body = value.slice(0, 12);
  const check = Number(value[12]);
  return isbn13CheckDigit(body) === check;
}

function isValidIsbn10(value: string): boolean {
  if (!/^\d{9}[\dX]$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < ISBN10_LEN; i++) {
    const ch = value[i];
    const digit = ch === "X" ? 10 : Number(ch);
    sum += digit * (ISBN10_LEN - i);
  }
  return sum % 11 === 0;
}

function isbn10ToIsbn13(isbn10: string): string {
  const core = `978${isbn10.slice(0, 9)}`;
  return `${core}${isbn13CheckDigit(core)}`;
}

export function isValidIsbn(raw: string): boolean {
  const compact = compactIsbn(raw);
  if (compact.length === ISBN13_LEN) return isValidIsbn13(compact);
  if (compact.length === ISBN10_LEN) return isValidIsbn10(compact);
  return false;
}

/** Normalize to ISBN-13 or throw if format/checksum is invalid. */
export function normalizeIsbn(raw: string): string {
  const compact = compactIsbn(raw);
  if (compact.length === ISBN13_LEN) {
    if (!isValidIsbn13(compact)) {
      throw new Error("Invalid ISBN-13 checksum");
    }
    return compact;
  }
  if (compact.length === ISBN10_LEN) {
    if (!isValidIsbn10(compact)) {
      throw new Error("Invalid ISBN-10 checksum");
    }
    return isbn10ToIsbn13(compact);
  }
  throw new Error("Invalid ISBN length");
}

/** Convert a 978-prefixed ISBN-13 to ISBN-10 for provider retry, or null when not applicable. */
export function isbn13ToIsbn10(isbn13: string): string | null {
  if (!isValidIsbn13(isbn13) || !isbn13.startsWith("978")) return null;
  const nine = isbn13.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(nine[i]) * (10 - i);
  }
  const check = (11 - (sum % 11)) % 11;
  const checkChar = check === 10 ? "X" : String(check);
  return `${nine}${checkChar}`;
}

/**
 * True when a decoded barcode is a book's ISBN: an EAN-13 in the 978/979 "Bookland"
 * range with a valid check digit. Other EAN-13s (price stickers, groceries) are not books.
 */
export function isIsbnBarcode(raw: string): boolean {
  const value = raw.trim();
  return /^97[89]\d{10}$/.test(value) && isValidIsbn13(value);
}

/** First decoded barcode value that is a book ISBN, or null. */
export function pickIsbnBarcode(rawValues: readonly string[]): string | null {
  const match = rawValues.find(isIsbnBarcode);
  return match === undefined ? null : match.trim();
}

/** True for a normalized ISBN-13 in a French-language registration group (978-2, 979-10). */
export function isFrenchLanguageGroupIsbn(isbn13: string): boolean {
  return isbn13.startsWith("9782") || isbn13.startsWith("97910");
}

/**
 * Pick one ISBN from a work's ISBN list as a normalized ISBN-13, preferring the
 * French-language registration groups (most French editions; a French publisher's
 * translation can still land there); otherwise the first valid one, as before.
 * Undefined when none is valid.
 */
export function pickPreferredIsbn(candidates: readonly unknown[]): string | undefined {
  let firstValid: string | undefined;
  for (const raw of candidates) {
    if (typeof raw !== "string" || !isValidIsbn(raw)) continue;
    const isbn = normalizeIsbn(raw);
    if (isFrenchLanguageGroupIsbn(isbn)) return isbn;
    firstValid ??= isbn;
  }
  return firstValid;
}
