import { describe, expect, it } from "vitest";

import { musicLinkIssue, parseReleaseYear } from "@/components/items/music-fields";
import { t } from "@/i18n";

describe("parseReleaseYear", () => {
  const invalid = { error: "L'année est un nombre entre 1000 et 2100." };

  it("reads a year, and an emptied field as no year", () => {
    expect(parseReleaseYear(" 2001 ")).toBe(2001);
    expect(parseReleaseYear("1000")).toBe(1000);
    expect(parseReleaseYear("2100")).toBe(2100);
    expect(parseReleaseYear("  ")).toBeNull();
  });

  it.each(["999", "2101", "20O1", "2001,5", "-2001", "l'an 2000"])(
    "says why « %s » isn't one",
    (text) => {
      expect(parseReleaseYear(text)).toEqual(invalid);
    },
  );
});

describe("musicLinkIssue", () => {
  it("accepts a whole address", () => {
    expect(musicLinkIssue("https://open.spotify.com/artist/4tZwfgrHOc3mvqYlEYSvVi")).toBeNull();
  });

  it.each([
    "open.spotify.com/artist/4tZ",
    "http://soundcloud.com/a",
    "javascript:alert(1)",
    "https://",
  ])("says what is expected instead of « %s »", (url) => {
    expect(musicLinkIssue(url)).toBe(t("edit.link.invalid"));
  });

  it("refuses an address no item can hold", () => {
    expect(musicLinkIssue(`https://a.fr/${"a".repeat(50_000)}`)).toBe(t("validation.textTooLong"));
  });
});
