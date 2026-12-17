import { PROJECT_RANK_PATTERN } from "../item";

/**
 * 024 order keys (plan § Order keys): a project's open ideas are ordered by a base-62 key, compared
 * as plain strings (`0-9 < A-Z < a-z` in code-unit order). A move writes only the moved idea's key,
 * taken strictly between its new neighbours' keys.
 *
 * A key is a variable-length integer part, then an optional fraction (the fractional indexing of
 * David Greenspan, public domain). The integer's head letter gives its length: `a0`…`az`, then
 * `b00`…`bzz` going up; `Zz`…`Z0`, then `Yzz`… going down. So appending at the end or putting an
 * idea on top adds a character only every 62, then 3 844, then 238 328 moves. A key between two
 * close keys grows a fraction instead: about one character per five insertions at the very same
 * spot, so some 300 drags to one place stay within the 64 characters the schema accepts. No key is
 * ever rebalanced (out of scope); the bound is tested.
 */

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const INTEGER_ZERO = "a0";
/** The lowest integer: nothing can be put before a key that is exactly this one. */
const SMALLEST_INTEGER = `A${"0".repeat(26)}`;

/** The schema's cap (`PROJECT_RANK_PATTERN`). */
export const PROJECT_RANK_MAX_LENGTH = 64;

export class ProjectRankError extends Error {
  constructor(message: string) {
    super(`project rank: ${message}`);
    this.name = "ProjectRankError";
  }
}

/** Length of the integer part announced by its head letter. */
function integerLength(head: string): number {
  if (head >= "a" && head <= "z") return head.charCodeAt(0) - "a".charCodeAt(0) + 2;
  if (head >= "A" && head <= "Z") return "Z".charCodeAt(0) - head.charCodeAt(0) + 2;
  throw new ProjectRankError(`invalid head ${head}`);
}

function integerPart(key: string): string {
  const length = integerLength(key.charAt(0));
  if (length > key.length) throw new ProjectRankError(`invalid key ${key}`);
  return key.slice(0, length);
}

/** True for a key this module can order against: the pattern, a full integer, no trailing 0. */
export function isProjectRank(key: string): boolean {
  if (!PROJECT_RANK_PATTERN.test(key) || key === SMALLEST_INTEGER) return false;
  try {
    const fraction = key.slice(integerPart(key).length);
    return !fraction.endsWith("0");
  } catch {
    return false;
  }
}

function checkKey(key: string): void {
  if (!isProjectRank(key)) throw new ProjectRankError(`invalid key ${key}`);
}

/** A fraction strictly between `a` and `b` (`b` null: above `a`); neither ends with 0. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let shared = 0;
    while ((a.charAt(shared) || "0") === b.charAt(shared)) shared += 1;
    if (shared > 0) return b.slice(0, shared) + midpoint(a.slice(shared), b.slice(shared));
  }
  const digitA = a === "" ? 0 : DIGITS.indexOf(a.charAt(0));
  const digitB = b === null ? DIGITS.length : DIGITS.indexOf(b.charAt(0));
  if (digitB - digitA > 1) return DIGITS.charAt(Math.round((digitA + digitB) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS.charAt(digitA) + midpoint(a.slice(1), null);
}

function incrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = integer.slice(1).split("");
  let carry = true;
  for (let index = digits.length - 1; carry && index >= 0; index -= 1) {
    const next = DIGITS.indexOf(digits[index]!) + 1;
    if (next === DIGITS.length) {
      digits[index] = "0";
    } else {
      digits[index] = DIGITS.charAt(next);
      carry = false;
    }
  }
  if (!carry) return head + digits.join("");
  if (head === "Z") return INTEGER_ZERO;
  if (head === "z") return null;
  const nextHead = String.fromCharCode(head.charCodeAt(0) + 1);
  if (nextHead > "a") digits.push("0");
  else digits.pop();
  return nextHead + digits.join("");
}

function decrementInteger(integer: string): string | null {
  const head = integer.charAt(0);
  const digits = integer.slice(1).split("");
  let borrow = true;
  for (let index = digits.length - 1; borrow && index >= 0; index -= 1) {
    const next = DIGITS.indexOf(digits[index]!) - 1;
    if (next === -1) {
      digits[index] = DIGITS.charAt(DIGITS.length - 1);
    } else {
      digits[index] = DIGITS.charAt(next);
      borrow = false;
    }
  }
  if (!borrow) return head + digits.join("");
  if (head === "a") return `Z${DIGITS.charAt(DIGITS.length - 1)}`;
  if (head === "A") return null;
  const nextHead = String.fromCharCode(head.charCodeAt(0) - 1);
  if (nextHead < "Z") digits.push(DIGITS.charAt(DIGITS.length - 1));
  else digits.pop();
  return nextHead + digits.join("");
}

/**
 * A key strictly between `before` and `after`: after `before` alone (append), before `after` alone
 * (« Mettre en haut »), or the first key of an empty list. Throws when `before >= after`.
 */
export function rankBetween(before?: string, after?: string): string {
  if (before !== undefined) checkKey(before);
  if (after !== undefined) checkKey(after);
  if (before !== undefined && after !== undefined && before >= after) {
    throw new ProjectRankError(`${before} is not before ${after}`);
  }
  if (before === undefined) {
    if (after === undefined) return INTEGER_ZERO;
    const integer = integerPart(after);
    const fraction = after.slice(integer.length);
    if (integer === SMALLEST_INTEGER) return integer + midpoint("", fraction);
    if (integer < after) return integer;
    const lower = decrementInteger(integer);
    if (lower === null) throw new ProjectRankError("no key before the smallest one");
    return lower;
  }
  const integer = integerPart(before);
  const fraction = before.slice(integer.length);
  if (after === undefined) {
    const higher = incrementInteger(integer);
    return higher === null ? integer + midpoint(fraction, null) : higher;
  }
  const afterInteger = integerPart(after);
  if (integer === afterInteger) return integer + midpoint(fraction, after.slice(integer.length));
  const higher = incrementInteger(integer);
  if (higher === null) throw new ProjectRankError("no key after the largest one");
  return higher < after ? higher : integer + midpoint(fraction, null);
}

/**
 * The key for an idea moved into `slot` of `ranks`, the ordered keys of the other open ideas (the
 * moved one left out). Ideas without a key, or with a key this module cannot read, are no bound.
 * When both neighbours share a key (two devices appended at once), no key fits between them: the
 * idea goes before that group when it must stay above the following idea (`keepAfter`, a move up),
 * or after it when it must stay below the previous one (`keepBefore`, a move down).
 */
export function rankForSlot(
  ranks: readonly (string | null)[],
  slot: number,
  keep: "keepAfter" | "keepBefore" = "keepAfter",
): string {
  const keys = ranks.map((rank) => (rank !== null && isProjectRank(rank) ? rank : null));
  const before = keys
    .slice(0, slot)
    .reduce<string | undefined>((last, key) => key ?? last, undefined);
  const after = keys.slice(slot).find((key) => key !== null) ?? undefined;
  if (before === undefined || after === undefined || before < after) {
    return rankBetween(before, after);
  }
  if (keep === "keepAfter") {
    const lower = keys.filter((key): key is string => key !== null && key < after);
    return rankBetween(lower.length === 0 ? undefined : lower.reduce(maxKey), after);
  }
  const higher = keys.filter((key): key is string => key !== null && key > before);
  return rankBetween(before, higher.length === 0 ? undefined : higher.reduce(minKey));
}

const maxKey = (a: string, b: string) => (a > b ? a : b);
const minKey = (a: string, b: string) => (a < b ? a : b);

/**
 * The shared order of a project's open ideas: by key, then by id, so two devices that wrote the
 * same key still show one order. Ideas without a key (none should be open) come last, by id.
 */
export function compareProjectIdeas(
  a: { id: string; projectRank: string | null },
  b: { id: string; projectRank: string | null },
): number {
  if (a.projectRank !== b.projectRank) {
    if (a.projectRank === null) return 1;
    if (b.projectRank === null) return -1;
    return a.projectRank < b.projectRank ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
