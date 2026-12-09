import { describe, expect, it } from "vitest";

import {
  bookCoverKeyToken,
  coverCacheKey,
  coverRequestPath,
  movieCoverKeyToken,
  parseBookCoverKey,
  parseCoverImdbId,
  parseCoverIsbn,
  parseCoverKeyToken,
  parseCoverSize,
  parseMovieCoverKey,
  parseOlCoverId,
  parseOpenLibraryWorkId,
  parseWikidataId,
} from "@/domain/cover-key";

const params = (query: string) => new URLSearchParams(query);

describe("cover key validation", () => {
  it("accepts positive Open Library cover ids only", () => {
    expect(parseOlCoverId("12547191")).toBe(12547191);
    expect(parseOlCoverId(2137711)).toBe(2137711);
    for (const raw of ["0", "-1", "1.5", "12a", "", null, "1234567890123", 0, -4, 1.5]) {
      expect(parseOlCoverId(raw)).toBeUndefined();
    }
  });

  it("accepts ISBN-10 and ISBN-13 with a valid checksum, hyphens stripped, as ISBN-13", () => {
    expect(parseCoverIsbn("9782246831457")).toBe("9782246831457");
    expect(parseCoverIsbn("978-2-07-061275-8")).toBe("9782070612758");
    expect(parseCoverIsbn("2070612759")).toBe("9782070612758");
    expect(parseCoverIsbn("9782070612759")).toBeUndefined();
    expect(parseCoverIsbn("not-an-isbn")).toBeUndefined();
    expect(parseCoverIsbn(null)).toBeUndefined();
  });

  it("accepts Open Library work ids, Wikidata ids and IMDb ids in their exact formats", () => {
    expect(parseOpenLibraryWorkId("OL20893680W")).toBe("OL20893680W");
    expect(parseOpenLibraryWorkId("/works/OL45804W")).toBe("OL45804W");
    expect(parseOpenLibraryWorkId("OL45804M")).toBeUndefined();
    expect(parseOpenLibraryWorkId("https://openlibrary.org/works/OL1W")).toBeUndefined();
    expect(parseWikidataId("Q96060370")).toBe("Q96060370");
    expect(parseWikidataId("P18")).toBeUndefined();
    expect(parseWikidataId("Q12x")).toBeUndefined();
    expect(parseCoverImdbId("tt17009710")).toBe("tt17009710");
    expect(parseCoverImdbId("tt0034583")).toBe("tt0034583");
    expect(parseCoverImdbId("tt123456")).toBeUndefined();
    expect(parseCoverImdbId("tt1234567890")).toBeUndefined();
  });

  it("defaults the size to s", () => {
    expect(parseCoverSize("m")).toBe("m");
    expect(parseCoverSize("s")).toBe("s");
    expect(parseCoverSize("xl")).toBe("s");
    expect(parseCoverSize(null)).toBe("s");
  });
});

describe("parseBookCoverKey / parseMovieCoverKey", () => {
  it("keeps the valid parameters and drops the invalid ones", () => {
    expect(parseBookCoverKey(params("isbn=bad&work=OL1W&size=m"))).toEqual({
      kind: "book",
      work: "OL1W",
      size: "m",
    });
    expect(parseMovieCoverKey(params("qid=Q20856802&imdb=nope"))).toEqual({
      kind: "movie",
      qid: "Q20856802",
      size: "s",
    });
  });

  it("returns null when no valid key remains, and never reads URLs or file names", () => {
    expect(parseBookCoverKey(params(""))).toBeNull();
    expect(parseBookCoverKey(params("isbn=123&work=x&olcover=-3"))).toBeNull();
    expect(parseBookCoverKey(params("url=https://evil.test/a.jpg&file=a.jpg"))).toBeNull();
    expect(parseMovieCoverKey(params("file=Poster.jpg"))).toBeNull();
    expect(parseMovieCoverKey(params("qid=Q1x&imdb=tt1"))).toBeNull();
  });

  it("ignores unknown parameters", () => {
    expect(parseBookCoverKey(params("olcover=7&foo=bar"))).toEqual({
      kind: "book",
      olcover: 7,
      size: "s",
    });
  });
});

describe("canonical cover key", () => {
  it("lists parameters in a fixed order with absent ones omitted", () => {
    expect(
      coverCacheKey({
        kind: "book",
        work: "OL1W",
        isbn: "9782070612758",
        olcover: 5,
        size: "s",
      }),
    ).toBe("book|olcover=5|isbn=9782070612758|work=OL1W|s");
    expect(coverCacheKey({ kind: "book", work: "OL1W", size: "m" })).toBe("book|work=OL1W|m");
    expect(coverCacheKey({ kind: "movie", imdb: "tt3783958", qid: "Q1", size: "s" })).toBe(
      "movie|qid=Q1|imdb=tt3783958|s",
    );
  });

  it("gives equal keys equal request paths whatever the query order", () => {
    const a = parseBookCoverKey(params("work=OL1W&isbn=2070612759"));
    const b = parseBookCoverKey(params("isbn=9782070612758&size=s&work=OL1W"));
    expect(a && coverRequestPath(a)).toBe("/api/covers/book?isbn=9782070612758&work=OL1W&size=s");
    expect(b && coverRequestPath(b)).toBe(a && coverRequestPath(a));
    expect(coverRequestPath({ kind: "movie", imdb: "tt3783958", size: "m" })).toBe(
      "/api/covers/movie?imdb=tt3783958&size=m",
    );
  });
});

describe("hit cover key tokens", () => {
  it("round-trips olcover and qid tokens", () => {
    expect(bookCoverKeyToken(2137711)).toBe("olcover:2137711");
    expect(movieCoverKeyToken("Q20856802")).toBe("qid:Q20856802");
    expect(parseCoverKeyToken("olcover:2137711")).toEqual({ kind: "book", olcover: 2137711 });
    expect(parseCoverKeyToken("qid:Q20856802")).toEqual({ kind: "movie", qid: "Q20856802" });
  });

  it("rejects malformed tokens", () => {
    for (const token of ["", "olcover", "olcover:0", "qid:P18", "isbn:9782070612758", 42, null]) {
      expect(parseCoverKeyToken(token)).toBeNull();
    }
  });
});
