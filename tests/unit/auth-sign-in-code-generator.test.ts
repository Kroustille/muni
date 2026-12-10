import { describe, expect, it } from "vitest";
import { createSignInCodeGenerator } from "../../src/adapters/node/sign-in-code-generator";

describe("node sign-in code generator", () => {
  const SAMPLES = 20_000;
  const codes = Array.from({ length: SAMPLES }, createSignInCodeGenerator().generate);

  it("draws six decimal digits, leading zeros included", () => {
    expect(codes.every((code) => /^[0-9]{6}$/.test(code))).toBe(true);
    expect(codes.some((code) => code.startsWith("0"))).toBe(true);
  });

  it("uses every digit about as often at every position", () => {
    // ±15 % is about 7 standard deviations: never flaky, yet a missing, stuck or doubled digit
    // (a leading digit that is never 0, a range off by one decade) fails.
    const expected = SAMPLES / 10;
    for (let position = 0; position < 6; position++) {
      const counts = Array<number>(10).fill(0);
      for (const code of codes) counts[Number(code[position])] += 1;
      for (const count of counts) {
        expect(count).toBeGreaterThan(expected * 0.85);
        expect(count).toBeLessThan(expected * 1.15);
      }
    }
  });

  it("does not repeat itself", () => {
    expect(new Set(codes).size).toBeGreaterThan(SAMPLES * 0.98);
  });
});
