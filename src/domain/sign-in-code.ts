/**
 * Sign-in code: six digits mailed with each magic link, so an installed PWA (iOS keeps its
 * cookies apart from Safari, where the link opens) can sign in without leaving the app. The
 * code and the link are two ways to consume the same token (contracts/auth-api.md).
 */

export const SIGN_IN_CODE_LENGTH = 6;
/** Number of distinct codes: 000000 to 999999. */
export const SIGN_IN_CODE_SPACE = 10 ** SIGN_IN_CODE_LENGTH;
/** Code attempts a token allows; after this many wrong codes it is dead, link included. */
export const SIGN_IN_CODE_MAX_ATTEMPTS = 5;

/** The code for a uniform integer in [0, SIGN_IN_CODE_SPACE): six digits, leading zeros kept. */
export function signInCodeFromInt(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value >= SIGN_IN_CODE_SPACE) {
    throw new RangeError(`Sign-in code out of range: ${value}`);
  }
  return String(value).padStart(SIGN_IN_CODE_LENGTH, "0");
}

/** « 482 913 »: two groups of three, easier to read and type. */
export function formatSignInCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** Spaces (regular, no-break, narrow no-break) and dashes people type or paste between groups. */
const CODE_SEPARATORS = /[\s  -]/g;
const CODE_DIGITS = /^[0-9]{6}$/;

/** The six digits of a typed or pasted code (« 482 913 », « 482913 »), or null. */
export function parseSignInCode(input: string): string | null {
  const digits = input.replace(CODE_SEPARATORS, "");
  return CODE_DIGITS.test(digits) ? digits : null;
}

/** What the code field keeps while typing or pasting: its digits, six at most. */
export function signInCodeFieldValue(raw: string): string {
  return raw.replace(/[^0-9]/g, "").slice(0, SIGN_IN_CODE_LENGTH);
}

/** What the stored code hash covers: bound to its token, so equal codes hash apart. */
export function signInCodeDigestInput(tokenHash: string, code: string): string {
  return `sign-in-code:${tokenHash}:${code}`;
}

/** Equality whose duration does not depend on where the strings first differ. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

/** The parts of a magic-link token that decide whether its link or its code still works. */
export type SignInCodeToken = {
  codeHash: string | null;
  codeAttempts: number;
  consumedAt: Date | null;
  expiresAt: Date;
};

export type SignInCodeCheck = "match" | "used" | "expired" | "no_code" | "locked" | "mismatch";

/**
 * Outcome of one code attempt on the newest token of an email. `codeAttempts` already counts
 * this attempt (counted first, atomically, so parallel guesses cannot exceed the budget).
 * Every outcome but "match" gets the same neutral answer, like an email without a token.
 */
export function checkSignInCode(
  token: SignInCodeToken,
  submittedHash: string,
  now: Date,
): SignInCodeCheck {
  if (token.consumedAt !== null) return "used";
  if (token.expiresAt.getTime() <= now.getTime()) return "expired";
  if (token.codeHash === null) return "no_code";
  if (token.codeAttempts > SIGN_IN_CODE_MAX_ATTEMPTS) return "locked";
  return constantTimeEqual(token.codeHash, submittedHash) ? "match" : "mismatch";
}

/** Whether the link still signs in: unused, unexpired and not killed by wrong codes. */
export function isMagicLinkTokenUsable(token: SignInCodeToken, now: Date): boolean {
  return (
    token.consumedAt === null &&
    token.expiresAt.getTime() > now.getTime() &&
    token.codeAttempts < SIGN_IN_CODE_MAX_ATTEMPTS
  );
}
