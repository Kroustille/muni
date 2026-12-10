import { describe, expect, it } from "vitest";

import { isValidImdbId } from "@/domain/imdb";

describe("IMDb ids", () => {
  it.each(["tt0211915", "tt12345678", "tt123456789", " tt0211915 "])("accepts %s", (id) => {
    expect(isValidImdbId(id)).toBe(true);
  });

  it.each(["", "tt", "tt123456", "tt1234567890", "nm0000123", "tt0211915\nx", "TT0211915"])(
    "rejects %j",
    (id) => {
      expect(isValidImdbId(id)).toBe(false);
    },
  );
});
