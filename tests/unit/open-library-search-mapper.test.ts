import { describe, expect, it } from "vitest";

import {
  mapSearchResponseToHits,
  OPEN_LIBRARY_SEARCH_FIELDS,
} from "@/adapters/open-library/open-library-search-mapper";

describe("mapSearchResponseToHits", () => {
  it("maps docs with valid ISBN and metadata", () => {
    const hits = mapSearchResponseToHits(
      {
        docs: [
          {
            key: "/works/OL10263W",
            title: "Le Petit Prince",
            author_name: ["Antoine de Saint-Exupéry"],
            isbn: ["9782070368228", "invalid"],
            first_publish_year: 1943,
            publisher: ["Gallimard"],
          },
        ],
      },
      10,
    );
    expect(hits).toEqual([
      {
        isbn: "9782070368228",
        title: "Le Petit Prince",
        author: "Antoine de Saint-Exupéry",
        publicationYear: 1943,
        publisher: "Gallimard",
        workId: "OL10263W",
      },
    ]);
  });

  it("skips docs without title or valid ISBN", () => {
    expect(
      mapSearchResponseToHits(
        {
          docs: [{ title: "No ISBN" }, { isbn: ["9782070368228"] }],
        },
        10,
      ),
    ).toEqual([]);
  });

  it("yields no hits for the default search.json doc shape, which has no isbn", () => {
    // Open Library only returns `isbn` (and `publisher`) when `fields=` asks for them.
    // Without it every doc is dropped here, which is why the adapter requests
    // OPEN_LIBRARY_SEARCH_FIELDS explicitly.
    const defaultShapeDoc = {
      key: "/works/OL10263W",
      title: "Le petit prince",
      author_name: ["Antoine de Saint-Exupéry"],
      first_publish_year: 1943,
      language: ["fre", "eng"],
      cover_i: 10708272,
      edition_count: 700,
    };
    expect(mapSearchResponseToHits({ docs: [defaultShapeDoc] }, 10)).toEqual([]);
  });

  it("prefers a French-language group ISBN among a work's ISBNs", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          {
            title: "Le Petit Prince",
            isbn: ["0547338023", "9780547338026", "2070116271", "9782070116270"],
          },
        ],
      },
      10,
    );
    expect(hit?.isbn).toBe("9782070116270");
  });

  it("applies maxResults after dropping docs without ISBN", () => {
    const hits = mapSearchResponseToHits(
      {
        docs: [
          { title: "No ISBN 1" },
          { title: "No ISBN 2" },
          { title: "A", isbn: ["9782070612758"] },
          { title: "B", isbn: ["9780306406157"] },
          { title: "C", isbn: ["9782070368228"] },
        ],
      },
      2,
    );
    expect(hits.map((hit) => hit.title)).toEqual(["A", "B"]);
  });
});

describe("OPEN_LIBRARY_SEARCH_FIELDS", () => {
  it("lists every search.json field the mapper reads", () => {
    expect(OPEN_LIBRARY_SEARCH_FIELDS).toEqual(
      expect.arrayContaining([
        "key",
        "title",
        "author_name",
        "isbn",
        "first_publish_year",
        "publisher",
      ]),
    );
  });
});
