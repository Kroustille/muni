import { describe, expect, it } from "vitest";

import {
  mapSearchResponseToHits,
  OPEN_LIBRARY_SEARCH_FIELDS,
  type OpenLibrarySearchDoc,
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

  it("carries the cover key of the shown edition, else of the work (016 covers)", () => {
    const work = {
      key: "/works/OL10263W",
      title: "Le Petit Prince",
      isbn: ["9782070368228"],
      cover_i: 10708272,
    };
    const [fromWork] = mapSearchResponseToHits({ docs: [work] }, 10);
    expect(fromWork?.coverKey).toBe("olcover:10708272");

    const [fromEdition] = mapSearchResponseToHits(
      {
        docs: [
          {
            ...work,
            editions: {
              docs: [{ title: "Le Petit Prince", isbn: ["9782070612758"], cover_i: 2137711 }],
            },
          },
        ],
      },
      10,
    );
    expect(fromEdition?.isbn).toBe("9782070612758");
    expect(fromEdition?.coverKey).toBe("olcover:2137711");
  });

  it("leaves the cover key out without a usable cover id", () => {
    const doc = { key: "/works/OL1W", title: "Sans couverture", isbn: ["9782070368228"] };
    const hits = mapSearchResponseToHits(
      { docs: [doc, { ...doc, cover_i: -1 }, { ...doc, cover_i: 1.5 }] },
      10,
    );
    expect(hits.map((hit) => hit.coverKey)).toEqual([undefined, undefined, undefined]);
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

describe("mapSearchResponseToHits — best French edition (lang=fr)", () => {
  /** Shape of search.json docs with lang=fr and the editions sub-document (observed live, Dec 2026). */
  function crawdadsDoc(editions?: OpenLibrarySearchDoc["editions"]): OpenLibrarySearchDoc {
    return {
      key: "/works/OL18766691W",
      title: "Where the Crawdads Sing",
      author_name: ["Delia Owens"],
      isbn: ["9780735219090", "9783453424012", "9782021412864"],
      first_publish_year: 2018,
      publisher: ["G.P. Putnam's Sons"],
      editions,
    };
  }

  it("shows the French edition's title, ISBN and publisher", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          crawdadsDoc({
            numFound: 44,
            start: 0,
            numFoundExact: true,
            docs: [
              {
                title: "Là où chantent les ecrevisses",
                publisher: ["de Noyelles"],
                isbn: ["9782298166569", "2298166560"],
              },
            ],
          }),
        ],
      },
      10,
    );
    expect(hit).toEqual({
      isbn: "9782298166569",
      title: "Là où chantent les ecrevisses",
      author: "Delia Owens",
      publicationYear: 2018,
      publisher: "de Noyelles",
      workId: "OL18766691W",
    });
  });

  it("keeps the work title when the edition title only differs by case or accents", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          {
            key: "/works/OL1W",
            title: "Bonjour tristesse",
            isbn: ["9782266344258"],
            editions: { docs: [{ title: "bonjour tristesse", isbn: ["9782266038232"] }] },
          },
        ],
      },
      10,
    );
    expect(hit?.title).toBe("Bonjour tristesse");
    expect(hit?.isbn).toBe("9782266038232");
  });

  it("falls back to the work ISBN and publisher when the edition has no valid ISBN", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [crawdadsDoc({ docs: [{ title: "Là où chantent les écrevisses", isbn: ["bad"] }] })],
      },
      10,
    );
    expect(hit?.title).toBe("Là où chantent les écrevisses");
    expect(hit?.isbn).toBe("9782021412864");
    expect(hit?.publisher).toBe("G.P. Putnam's Sons");
  });

  it("prefers a French-language group ISBN of the work over a foreign one of the edition", () => {
    // Live: « Le petit prince » best edition is a Dutch school edition (978-90…).
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          {
            key: "/works/OL10263W",
            title: "Le Petit Prince",
            isbn: ["9780156012195", "9782374950143"],
            publisher: ["Gallimard"],
            editions: {
              docs: [{ title: "Le petit prince", isbn: ["9789001708528"], publisher: ["Wolters"] }],
            },
          },
        ],
      },
      10,
    );
    expect(hit?.isbn).toBe("9782374950143");
    expect(hit?.publisher).toBe("Gallimard");
  });

  it("keeps the edition's foreign ISBN when the work has no French-language group ISBN either", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          {
            title: "Blacksad",
            isbn: ["9788498143584", "9781595823939"],
            editions: { docs: [{ title: "Blacksad", isbn: ["9781595823939"] }] },
          },
        ],
      },
      10,
    );
    expect(hit?.isbn).toBe("9781595823939");
  });

  it("falls back to the work title and ISBN without an edition or with a blank edition title", () => {
    for (const editions of [undefined, { docs: [] }, { docs: [{ title: "  " }] }]) {
      const [hit] = mapSearchResponseToHits({ docs: [crawdadsDoc(editions)] }, 10);
      expect(hit?.title).toBe("Where the Crawdads Sing");
      expect(hit?.isbn).toBe("9782021412864");
    }
  });

  it("keeps a doc whose only ISBN comes from its edition", () => {
    const [hit] = mapSearchResponseToHits(
      {
        docs: [
          {
            key: "/works/OL2W",
            title: "L'étranger",
            editions: { docs: [{ title: "L'étranger", isbn: ["2070360024"] }] },
          },
        ],
      },
      10,
    );
    expect(hit?.isbn).toBe("9782070360024");
  });
});

describe("OPEN_LIBRARY_SEARCH_FIELDS", () => {
  it("lists every search.json field the mapper reads, including the best edition's", () => {
    expect(OPEN_LIBRARY_SEARCH_FIELDS).toEqual([
      "key",
      "title",
      "author_name",
      "isbn",
      "first_publish_year",
      "publisher",
      "cover_i",
      "editions",
      "editions.title",
      "editions.isbn",
      "editions.publisher",
      "editions.cover_i",
    ]);
  });
});
