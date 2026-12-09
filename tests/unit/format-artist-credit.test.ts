import { describe, expect, it } from "vitest";

import { formatArtistCredit } from "@/adapters/musicbrainz/format-artist-credit";

// MusicBrainz puts each join phrase on the credit it FOLLOWS; the last credit has none.
describe("formatArtistCredit", () => {
  it("appends each join phrase after its credited name", () => {
    expect(
      formatArtistCredit([
        { name: "Daft Punk", joinphrase: " feat. ", artist: { name: "Daft Punk" } },
        { name: "Pharrell Williams", artist: { name: "Pharrell Williams" } },
      ]),
    ).toBe("Daft Punk feat. Pharrell Williams");
  });

  it("joins three credits with their join phrases", () => {
    expect(
      formatArtistCredit([
        { name: "Cuebrick", joinphrase: ", " },
        { name: "Charles B", joinphrase: " & " },
        { name: "NOBILEE", joinphrase: "" },
      ]),
    ).toBe("Cuebrick, Charles B & NOBILEE");
  });

  it("falls back to nested artist name", () => {
    expect(formatArtistCredit([{ artist: { name: "Khruangbin" } }])).toBe("Khruangbin");
  });

  it("returns an empty string without credits", () => {
    expect(formatArtistCredit(undefined)).toBe("");
    expect(formatArtistCredit([])).toBe("");
  });
});
