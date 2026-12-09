import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { mapBnfRecordsToHit } from "@/adapters/bnf/bnf-record-mapper";
import { readSruUnimarcRecords, type UnimarcRecord } from "@/adapters/bnf/unimarc";

const FIXTURES = join(process.cwd(), "tests/fixtures/bnf");

function fixtureRecords(name: string): UnimarcRecord[] {
  return readSruUnimarcRecords(readFileSync(join(FIXTURES, name), "utf8"));
}

type FieldSpec = [tag: string, subfields: [code: string, value: string][], ind2?: string];

/** Builds a record shaped like the ones readSruUnimarcRecords returns. */
function record(fields: FieldSpec[]): UnimarcRecord {
  return {
    leader: "     nam  22        450 ",
    controlFields: {},
    dataFields: fields.map(([tag, subfields, ind2 = " "]) => ({
      tag,
      ind1: " ",
      ind2,
      subfields: subfields.map(([code, value]) => ({ code, value })),
    })),
  };
}

const ISBN = "9782070000005";

function isbnField(isbn = ISBN): FieldSpec {
  return ["010", [["a", isbn]]];
}

describe("mapBnfRecordsToHit — real BnF records", () => {
  it("maps a novel: title without the genre, author in reading order, imprint, pages and summary", () => {
    const hit = mapBnfRecordsToHit(
      fixtureRecords("sru-9782072895098-anomalie.xml"),
      "9782072895098",
    );

    expect(hit).toEqual({
      isbn: "9782072895098",
      title: "L'anomalie",
      author: "Hervé Le Tellier",
      synopsis: expect.stringMatching(/^« Il est une chose admirable .* nous échappe\.$/),
      genres: ["Roman"],
      publicationYear: 2020,
      publisher: "Gallimard",
      pageCount: 332,
    });
  });

  it("keeps the scénariste and the dessinateur of a comic, not the 'd'après' creators", () => {
    expect(
      mapBnfRecordsToHit(fixtureRecords("sru-9782014001334-iris-blanc.xml"), "9782014001334"),
    ).toEqual({
      isbn: "9782014001334",
      title: "L'iris blanc",
      author: "Fabcaro, Didier Conrad",
      publicationYear: 2023,
      publisher: "Hachette",
      pageCount: 48,
    });
  });

  it("recognises a comic from its 'Bandes dessinées' form heading (older ISBN-10 record)", () => {
    expect(
      mapBnfRecordsToHit(fixtureRecords("sru-2205049658-blacksad.xml"), "9782205049657"),
    ).toEqual({
      isbn: "9782205049657",
      title: "Quelque part entre les ombres",
      author: "Juan Díaz Canales, Juanjo Guarnido",
      genres: ["Bandes dessinées"],
      publicationYear: 2000,
      publisher: "Dargaud",
      pageCount: 48,
    });
  });

  it("leaves the translator out", () => {
    expect(
      mapBnfRecordsToHit(fixtureRecords("sru-9782368120354-maia.xml"), "9782368120354"),
    ).toEqual({
      isbn: "9782368120354",
      title: "Maia",
      author: "Lucinda Riley",
      genres: ["Roman"],
      publicationYear: 2015,
      publisher: "Charleston",
      pageCount: 508,
    });
  });

  it("keeps a contributor without role code when nobody is coded as author (provisional record)", () => {
    expect(
      mapBnfRecordsToHit(fixtureRecords("sru-9782073142412-houris.xml"), "9782073142412"),
    ).toEqual({
      isbn: "9782073142412",
      title: "Houris",
      author: "Kamel Daoud",
      synopsis: expect.stringContaining("Aube est une jeune Algérienne"),
      publicationYear: 2026,
      publisher: "Éditions Gallimard",
      pageCount: 519,
    });
  });

  it("returns null when there is no record", () => {
    expect(mapBnfRecordsToHit([], ISBN)).toBeNull();
  });
});

describe("mapBnfRecordsToHit — record choice", () => {
  it("prefers the record whose ISBN matches, then falls back to the first record", () => {
    const boxSet = record([isbnField("9782070000012"), ["200", [["a", "Coffret"]]]]);
    const book = record([isbnField(), ["200", [["a", "Le livre"]]]]);

    expect(mapBnfRecordsToHit([boxSet, book], ISBN)?.title).toBe("Le livre");
    expect(mapBnfRecordsToHit([boxSet], ISBN)?.title).toBe("Coffret");
  });

  it("matches an ISBN-10, a hyphenated ISBN or the EAN in 073 when 010 has a typo", () => {
    const other = record([isbnField("9782070000012"), ["200", [["a", "Autre"]]]]);
    const isbn10 = record([
      ["010", [["a", "2-07-000000-1"]]],
      ["200", [["a", "Ancien"]]],
    ]);
    const ean = record([
      ["010", [["a", "979-10-414-1284-7"]]],
      ["073", [["a", "9791041412846"]], "0"],
      ["200", [["a", "Collector"]]],
    ]);

    expect(mapBnfRecordsToHit([other, isbn10], ISBN)?.title).toBe("Ancien");
    expect(mapBnfRecordsToHit([other, ean], "9791041412846")?.title).toBe("Collector");
  });

  it("returns null when the chosen record has no title", () => {
    expect(
      mapBnfRecordsToHit([record([isbnField(), ["200", [["f", "Anonyme"]]]])], ISBN),
    ).toBeNull();
  });
});

describe("mapBnfRecordsToHit — titles", () => {
  function titleOf(subfields: [string, string][]): string | undefined {
    return mapBnfRecordsToHit([record([isbnField(), ["200", subfields]])], ISBN)?.title;
  }

  it("appends a real subtitle but sends genre words to genres", () => {
    const hit = mapBnfRecordsToHit(
      [
        record([
          isbnField(),
          [
            "200",
            [
              ["a", "L'amie prodigieuse"],
              ["e", "enfance, adolescence"],
              ["e", "roman"],
              ["f", "Elena Ferrante"],
            ],
          ],
        ]),
      ],
      ISBN,
    );
    expect(hit?.title).toBe("L'amie prodigieuse : enfance, adolescence");
    expect(hit?.genres).toEqual(["Roman"]);
    expect(
      titleOf([
        ["a", "Système 1, système 2"],
        ["e", "les deux vitesses de la pensée"],
      ]),
    ).toBe("Système 1, système 2 : les deux vitesses de la pensée");
  });

  it("treats 'roman policier' and other genre words as genres", () => {
    const hit = mapBnfRecordsToHit(
      [
        record([
          isbnField(),
          [
            "200",
            [
              ["a", "Le crime"],
              ["e", "roman policier"],
              ["e", "nouvelles"],
            ],
          ],
        ]),
      ],
      ISBN,
    );
    expect(hit?.title).toBe("Le crime");
    expect(hit?.genres).toEqual(["Roman policier", "Nouvelles"]);
  });

  it("adds part number and part name with ISBD punctuation", () => {
    expect(
      titleOf([
        ["a", "Le problème à trois corps"],
        ["e", "roman"],
        ["h", "1"],
      ]),
    ).toBe("Le problème à trois corps. 1");
    expect(
      titleOf([
        ["a", "L'attaque des titans"],
        ["h", "1"],
        ["i", "Le début"],
      ]),
    ).toBe("L'attaque des titans. 1, Le début");
    expect(
      titleOf([
        ["a", "Œuvres"],
        ["i", "Poésie"],
      ]),
    ).toBe("Œuvres. Poésie");
  });

  it("joins several titles proper and drops trailing ISBD punctuation, not periods", () => {
    expect(
      titleOf([
        ["a", "Candide"],
        ["a", "Zadig ;"],
      ]),
    ).toBe("Candide ; Zadig");
    expect(titleOf([["a", "Blacksad /"]])).toBe("Blacksad");
    expect(titleOf([["a", "Et après..."]])).toBe("Et après...");
    expect(titleOf([["a", "Les enquêtes de Mr."]])).toBe("Les enquêtes de Mr.");
  });
});

describe("mapBnfRecordsToHit — authors", () => {
  function authorOf(fields: FieldSpec[]): string | undefined {
    return mapBnfRecordsToHit([record([isbnField(), ["200", [["a", "Titre"]]], ...fields])], ISBN)
      ?.author;
  }

  it("lists co-authors from 700 and 701 in record order", () => {
    expect(
      authorOf([
        [
          "700",
          [
            ["a", "Mr Tan"],
            ["f", "1981-...."],
            ["4", "070"],
          ],
        ],
        [
          "701",
          [
            ["a", "Miss Prickly"],
            ["4", "070"],
          ],
        ],
      ]),
    ).toBe("Mr Tan, Miss Prickly");
  });

  it("puts the forename first and keeps particles", () => {
    expect(
      authorOf([
        [
          "700",
          [
            ["a", "Saint-Exupéry"],
            ["b", "Antoine de"],
            ["4", "070"],
          ],
        ],
      ]),
    ).toBe("Antoine de Saint-Exupéry");
  });

  it("counts a scénariste (690) as an author", () => {
    expect(
      authorOf([
        [
          "700",
          [
            ["a", "Goscinny"],
            ["b", "René"],
            ["4", "690"],
          ],
        ],
        [
          "702",
          [
            ["a", "Uderzo"],
            ["b", "Albert"],
            ["4", "440"],
          ],
        ],
      ]),
    ).toBe("René Goscinny");
  });

  it("lists a person once even when coded with two roles", () => {
    expect(
      authorOf([
        [
          "608",
          [
            ["a", "Bandes dessinées"],
            ["2", "rameau"],
          ],
        ],
        [
          "700",
          [
            ["a", "Sattouf"],
            ["b", "Riad"],
            ["4", "070"],
          ],
        ],
        [
          "702",
          [
            ["a", "Sattouf"],
            ["b", "Riad"],
            ["4", "440"],
          ],
        ],
      ]),
    ).toBe("Riad Sattouf");
  });

  it("falls back to translators or illustrators when that is all there is", () => {
    expect(
      authorOf([
        [
          "702",
          [
            ["a", "Galland"],
            ["b", "Antoine"],
            ["4", "730"],
          ],
        ],
      ]),
    ).toBe("Antoine Galland");
  });

  it("omits the author when the record names nobody", () => {
    expect(authorOf([])).toBeUndefined();
  });
});

describe("mapBnfRecordsToHit — imprint, extent and genres", () => {
  function hitOf(fields: FieldSpec[]) {
    return mapBnfRecordsToHit([record([isbnField(), ["200", [["a", "Titre"]]], ...fields])], ISBN);
  }

  it("reads the publisher from 214 (publication, not manufacture) before 210", () => {
    const hit = hitOf([
      [
        "214",
        [
          ["a", "45-Malesherbes"],
          ["c", "Maury impr."],
        ],
        "3",
      ],
      [
        "214",
        [
          ["a", "Paris"],
          ["c", "le Livre de poche"],
          ["d", "DL 2023"],
        ],
        "0",
      ],
      [
        "210",
        [
          ["c", "Ignoré"],
          ["d", "1999"],
        ],
      ],
    ]);
    expect(hit?.publisher).toBe("Le Livre de poche");
    expect(hit?.publicationYear).toBe(2023);
  });

  it("keeps an abbreviated publisher name whole", () => {
    expect(hitOf([["214", [["c", "Pika éd."]], "0"]])?.publisher).toBe("Pika éd.");
  });

  it("drops cataloguer brackets around the publisher and the date", () => {
    const hit = hitOf([
      [
        "214",
        [
          ["c", "[Univers Poche]"],
          ["d", "[DL 2023]"],
        ],
        "0",
      ],
    ]);
    expect(hit?.publisher).toBe("Univers Poche");
    expect(hit?.publicationYear).toBe(2023);
  });

  it("prefers the coded date in 100 over the imprint date", () => {
    const hit = hitOf([
      ["100", [["a", "20120419d2011    m  y0frey50      ba"]]],
      [
        "210",
        [
          ["c", "Flammarion"],
          ["d", "impr. 2012"],
        ],
      ],
    ]);
    expect(hit?.publicationYear).toBe(2011);
  });

  it("ignores missing or out-of-range years", () => {
    expect(
      hitOf([
        [
          "210",
          [
            ["c", "Sans date"],
            ["d", "s.d."],
          ],
        ],
      ])?.publicationYear,
    ).toBeUndefined();
    expect(hitOf([["210", [["d", "0999"]]]])?.publicationYear).toBeUndefined();
  });

  it("reads the page count from the extent statement", () => {
    expect(hitOf([["215", [["a", "1 vol. (XII-555 p.)"]]]])?.pageCount).toBe(555);
    expect(hitOf([["215", [["a", "1 CD MP3"]]]])?.pageCount).toBeUndefined();
    expect(hitOf([["215", [["a", "0 p."]]]])?.pageCount).toBeUndefined();
  });

  it("keeps rameau and CNLJ form headings as genres, deduplicated, but not audio ones", () => {
    const hit = hitOf([
      [
        "608",
        [
          ["a", "Bandes dessinées"],
          ["2", "rameau"],
        ],
      ],
      [
        "608",
        [
          ["a", "Bandes dessinées"],
          ["2", "CNLJ"],
        ],
      ],
      [
        "608",
        [
          ["a", "enregistrement parlé"],
          ["2", "frTAV"],
        ],
      ],
      [
        "608",
        [
          ["a", "Récits personnels"],
          ["2", "rameau"],
        ],
      ],
    ]);
    expect(hit?.genres).toEqual(["Bandes dessinées", "Récits personnels"]);
  });

  it("uses the first summary only", () => {
    const hit = hitOf([
      [
        "330",
        [
          ["a", "Premier résumé."],
          ["2", "éditeur"],
        ],
      ],
      ["330", [["a", "Second résumé."]]],
    ]);
    expect(hit?.synopsis).toBe("Premier résumé.");
  });
});
