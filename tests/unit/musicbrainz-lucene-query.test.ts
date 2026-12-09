import { describe, expect, it } from "vitest";

import { escapeLuceneQuery } from "@/adapters/musicbrainz/lucene-query";

describe("escapeLuceneQuery", () => {
  it("escapes a leading minus so -M- is not read as NOT M", () => {
    expect(escapeLuceneQuery("-M-")).toBe("\\-M\\-");
  });

  it("escapes every Lucene syntax character", () => {
    expect(escapeLuceneQuery('a+b-c&&d||e!f(g)h{i}j[k]l^m"n~o*p?q:r\\s/t')).toBe(
      'a\\+b\\-c\\&\\&d\\|\\|e\\!f\\(g\\)h\\{i\\}j\\[k\\]l\\^m\\"n\\~o\\*p\\?q\\:r\\\\s\\/t',
    );
  });

  it("lowercases AND / OR / NOT so they stay words, not operators", () => {
    expect(escapeLuceneQuery("Love AND Hate OR NOT")).toBe("Love and Hate or not");
    expect(escapeLuceneQuery("NOTHING ORANGE")).toBe("NOTHING ORANGE");
  });

  it("leaves apostrophes, accents and spaces alone", () => {
    expect(escapeLuceneQuery("J’en ai marre")).toBe("J’en ai marre");
    expect(escapeLuceneQuery("J'en ai marre")).toBe("J'en ai marre");
    expect(escapeLuceneQuery("Édith Piaf")).toBe("Édith Piaf");
  });
});
