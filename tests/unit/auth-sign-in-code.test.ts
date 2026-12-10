import { describe, expect, it } from "vitest";
import {
  checkSignInCode,
  constantTimeEqual,
  formatSignInCode,
  isMagicLinkTokenUsable,
  parseSignInCode,
  SIGN_IN_CODE_MAX_ATTEMPTS,
  SIGN_IN_CODE_SPACE,
  signInCodeDigestInput,
  signInCodeFieldValue,
  signInCodeFromInt,
  type SignInCodeToken,
} from "../../src/domain/sign-in-code";

const NOW = new Date("2026-12-10T10:00:00Z");
const LATER = new Date(NOW.getTime() + 15 * 60 * 1000);

describe("sign-in code format", () => {
  it("covers exactly the six-digit codes", () => {
    expect(SIGN_IN_CODE_SPACE).toBe(1_000_000);
    expect(signInCodeFromInt(482913)).toBe("482913");
    expect(signInCodeFromInt(999999)).toBe("999999");
  });

  it("keeps leading zeros", () => {
    expect(signInCodeFromInt(0)).toBe("000000");
    expect(signInCodeFromInt(42)).toBe("000042");
  });

  it.each([-1, 1_000_000, 1.5, Number.NaN])("refuses %d, outside the code space", (value) => {
    expect(() => signInCodeFromInt(value)).toThrow(RangeError);
  });

  it("groups the digits by three for reading", () => {
    expect(formatSignInCode("482913")).toBe("482 913");
    expect(formatSignInCode("000042")).toBe("000 042");
  });
});

describe("parseSignInCode", () => {
  it.each([
    ["482913", "482913"],
    ["482 913", "482913"],
    [" 482 913 ", "482913"],
    ["482 913", "482913"],
    ["482 913", "482913"],
    ["482-913", "482913"],
    ["000042", "000042"],
  ])("reads %j as %j", (input, expected) => {
    expect(parseSignInCode(input)).toBe(expected);
  });

  it.each(["", "48291", "4829130", "48a913", "482.913", "４８２９１３", "482913\n1"])(
    "refuses %j",
    (input) => {
      expect(parseSignInCode(input)).toBeNull();
    },
  );
});

describe("signInCodeFieldValue", () => {
  it.each([
    ["482 913", "482913"],
    ["482913", "482913"],
    ["Ton code : 482 913", "482913"],
    ["12", "12"],
    ["1234567", "123456"],
    ["abc", ""],
  ])("keeps the digits of %j: %j", (raw, expected) => {
    expect(signInCodeFieldValue(raw)).toBe(expected);
  });
});

describe("signInCodeDigestInput", () => {
  it("binds the code to its token, so equal codes on two tokens hash apart", () => {
    expect(signInCodeDigestInput("hash-a", "482913")).not.toBe(
      signInCodeDigestInput("hash-b", "482913"),
    );
    expect(signInCodeDigestInput("hash-a", "482913")).toContain("482913");
  });
});

describe("constantTimeEqual", () => {
  it("compares strings of equal length", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
  });

  it("refuses strings of different lengths", () => {
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });
});

describe("checkSignInCode (the attempt is already counted)", () => {
  const token = (overrides: Partial<SignInCodeToken> = {}): SignInCodeToken => ({
    codeHash: "right",
    codeAttempts: 1,
    consumedAt: null,
    expiresAt: LATER,
    ...overrides,
  });

  it("accepts the right code on a live token", () => {
    expect(checkSignInCode(token(), "right", NOW)).toBe("match");
  });

  it("refuses a wrong code", () => {
    expect(checkSignInCode(token(), "wrong", NOW)).toBe("mismatch");
  });

  it("refuses a token already used, by its link or its code", () => {
    expect(checkSignInCode(token({ consumedAt: NOW }), "right", NOW)).toBe("used");
  });

  it("refuses an expired token, including at the exact expiry instant", () => {
    expect(checkSignInCode(token({ expiresAt: NOW }), "right", NOW)).toBe("expired");
  });

  it("refuses a token sent before codes existed", () => {
    expect(checkSignInCode(token({ codeHash: null }), "right", NOW)).toBe("no_code");
  });

  it(`still accepts the right code on attempt ${SIGN_IN_CODE_MAX_ATTEMPTS}`, () => {
    expect(checkSignInCode(token({ codeAttempts: SIGN_IN_CODE_MAX_ATTEMPTS }), "right", NOW)).toBe(
      "match",
    );
  });

  it(`refuses even the right code after ${SIGN_IN_CODE_MAX_ATTEMPTS} wrong ones`, () => {
    expect(SIGN_IN_CODE_MAX_ATTEMPTS).toBe(5);
    expect(
      checkSignInCode(token({ codeAttempts: SIGN_IN_CODE_MAX_ATTEMPTS + 1 }), "right", NOW),
    ).toBe("locked");
  });
});

describe("isMagicLinkTokenUsable (link and confirmation page)", () => {
  const token = (overrides: Partial<SignInCodeToken> = {}): SignInCodeToken => ({
    codeHash: "right",
    codeAttempts: 0,
    consumedAt: null,
    expiresAt: LATER,
    ...overrides,
  });

  it("accepts a live token, even after a few wrong codes", () => {
    expect(isMagicLinkTokenUsable(token(), NOW)).toBe(true);
    expect(
      isMagicLinkTokenUsable(token({ codeAttempts: SIGN_IN_CODE_MAX_ATTEMPTS - 1 }), NOW),
    ).toBe(true);
  });

  it(`kills the link with the code after ${SIGN_IN_CODE_MAX_ATTEMPTS} wrong codes`, () => {
    expect(isMagicLinkTokenUsable(token({ codeAttempts: SIGN_IN_CODE_MAX_ATTEMPTS }), NOW)).toBe(
      false,
    );
  });

  it("refuses a used or expired token", () => {
    expect(isMagicLinkTokenUsable(token({ consumedAt: NOW }), NOW)).toBe(false);
    expect(isMagicLinkTokenUsable(token({ expiresAt: NOW }), NOW)).toBe(false);
  });
});
