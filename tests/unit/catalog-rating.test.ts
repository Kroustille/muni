import { describe, expect, it } from "vitest";

import { parseReviewScoreOutOfTen } from "@/domain/catalog-rating";

describe("parseReviewScoreOutOfTen", () => {
  it("keeps scores already out of 10", () => {
    expect(parseReviewScoreOutOfTen("8.0/10")).toBe(8);
    expect(parseReviewScoreOutOfTen("8.7/10")).toBe(8.7);
  });

  it("rescales /5 and /100 scores to /10", () => {
    expect(parseReviewScoreOutOfTen("4/5")).toBe(8);
    expect(parseReviewScoreOutOfTen("4.433/5")).toBe(8.9);
    expect(parseReviewScoreOutOfTen("75/100")).toBe(7.5);
    expect(parseReviewScoreOutOfTen("2/5")).toBe(4);
  });

  it("accepts a bare number between 0 and 10", () => {
    expect(parseReviewScoreOutOfTen("8.3")).toBe(8.3);
    expect(parseReviewScoreOutOfTen(" 7 ")).toBe(7);
  });

  it("rejects percentages, which count positive reviews rather than rate the title", () => {
    expect(parseReviewScoreOutOfTen("91%")).toBeUndefined();
  });

  it("rejects labels, out-of-range values and unusable scales", () => {
    expect(parseReviewScoreOutOfTen("besonders wertvoll")).toBeUndefined();
    expect(parseReviewScoreOutOfTen("A")).toBeUndefined();
    expect(parseReviewScoreOutOfTen("94")).toBeUndefined();
    expect(parseReviewScoreOutOfTen("6/5")).toBeUndefined();
    expect(parseReviewScoreOutOfTen("3/0")).toBeUndefined();
    expect(parseReviewScoreOutOfTen("")).toBeUndefined();
  });
});
