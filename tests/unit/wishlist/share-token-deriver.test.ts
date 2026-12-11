import { describe, expect, it } from "vitest";

import { createShareTokenDeriver, hmacSha256 } from "@/adapters/node/share-token-deriver";
import { isShareTokenFormat } from "@/domain/wishlist";

import { OTHER_USER_ID, OWNER_ID, TEST_KEY_A, TEST_KEY_B } from "./fixtures";

const SHARE_ID = "20000000-0000-4000-8000-000000000001";
const OTHER_SHARE_ID = "20000000-0000-4000-8000-000000000002";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const ascii = (text: string) => new TextEncoder().encode(text);

describe("share token deriver (node adapter)", () => {
  it("computes HMAC-SHA256 as RFC 4231 says (test cases 1 and 2)", () => {
    expect(hex(hmacSha256(new Uint8Array(20).fill(0x0b), ascii("Hi There")))).toBe(
      "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
    );
    expect(hex(hmacSha256(ascii("Jefe"), ascii("what do ya want for nothing?")))).toBe(
      "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
    );
  });

  it("derives 43 base64url characters that pass the public format check", () => {
    const token = createShareTokenDeriver(TEST_KEY_A).derive(OWNER_ID, SHARE_ID);
    expect(token).toHaveLength(43);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isShareTokenFormat(token)).toBe(true);
  });

  it("is deterministic for the same key, user and share id", () => {
    const first = createShareTokenDeriver(TEST_KEY_A).derive(OWNER_ID, SHARE_ID);
    const second = createShareTokenDeriver(Uint8Array.from(TEST_KEY_A)).derive(OWNER_ID, SHARE_ID);
    expect(second).toBe(first);
  });

  it("differs when the key, the user or the share id changes", () => {
    const base = createShareTokenDeriver(TEST_KEY_A).derive(OWNER_ID, SHARE_ID);
    const variants = [
      createShareTokenDeriver(TEST_KEY_B).derive(OWNER_ID, SHARE_ID),
      createShareTokenDeriver(TEST_KEY_A).derive(OTHER_USER_ID, SHARE_ID),
      createShareTokenDeriver(TEST_KEY_A).derive(OWNER_ID, OTHER_SHARE_ID),
      // Swapped inputs give another message, hence another token.
      createShareTokenDeriver(TEST_KEY_A).derive(SHARE_ID, OWNER_ID),
    ];
    expect(new Set([base, ...variants]).size).toBe(5);
  });

  it("matches the derived token only, under the same key", () => {
    const deriver = createShareTokenDeriver(TEST_KEY_A);
    const token = deriver.derive(OWNER_ID, SHARE_ID);
    expect(deriver.matches(token, OWNER_ID, SHARE_ID)).toBe(true);

    const flipped = `${token.slice(0, 10)}${token[10] === "A" ? "B" : "A"}${token.slice(11)}`;
    expect(deriver.matches(flipped, OWNER_ID, SHARE_ID)).toBe(false);
    expect(deriver.matches(token, OWNER_ID, OTHER_SHARE_ID)).toBe(false);
    expect(deriver.matches(token, OTHER_USER_ID, SHARE_ID)).toBe(false);
    expect(createShareTokenDeriver(TEST_KEY_B).matches(token, OWNER_ID, SHARE_ID)).toBe(false);
  });

  it("never throws on a foreign or malformed token", () => {
    const deriver = createShareTokenDeriver(TEST_KEY_A);
    for (const presented of ["A".repeat(43), "_".repeat(43), "short", "", "é".repeat(43)]) {
      expect(() => deriver.matches(presented, OWNER_ID, SHARE_ID)).not.toThrow();
      expect(deriver.matches(presented, OWNER_ID, SHARE_ID)).toBe(false);
    }
  });

  it("refuses a key shorter than 32 bytes", () => {
    expect(() => createShareTokenDeriver(new Uint8Array(31))).toThrow();
  });
});
