import type { BookCatalogHit } from "@/application/ports/book-catalog-lookup";
import { isValidIsbn, normalizeIsbn } from "@/domain/isbn";
import { normalizeText } from "@/domain/text";

import {
  dataFields,
  firstSubfield,
  subfieldValues,
  type UnimarcDataField,
  type UnimarcRecord,
} from "./unimarc";

/**
 * Maps a BnF UNIMARC bibliographic record to a BookCatalogHit. Fields read:
 * 010/073 ISBN · 100 coded date · 200 title ($a title proper, $e other title information,
 * $h/$i part) · 210/214 imprint ($c publisher, $d date) · 215 extent · 330 summary ·
 * 608 form heading · 686 BnF class · 700/701/702 personal names ($a/$b, $4 relator code).
 */

/** UNIMARC relator codes ($4) shown as the book's author: Auteur du texte, Scénariste. */
const AUTHOR_ROLES = new Set(["070", "690"]);
/** Illustrateur: the dessinateur of a comic. Only counted as an author for comics. */
const ILLUSTRATOR_ROLE = "440";
const PERSONAL_NAME_TAGS = new Set(["700", "701", "702"]);
/** Class 805 of the Bibliographie nationale française: bandes dessinées. */
const COMICS_CLASS = "805";
/** Thesauri whose 608 form headings read as genres (not the audiovisual frTAV terms). */
const GENRE_THESAURI = new Set(["rameau", "cnlj"]);

/**
 * "Other title information" (200$e) that is a genre rather than a subtitle, accent- and
 * case-insensitive: "Petit pays : roman" is titled "Petit pays", genre "Roman".
 */
const GENRE_WORDS = new Set([
  "roman",
  "romans",
  "recit",
  "recits",
  "nouvelle",
  "nouvelles",
  "conte",
  "contes",
  "fable",
  "fables",
  "essai",
  "essais",
  "poeme",
  "poemes",
  "poesie",
  "poesies",
  "theatre",
  "temoignage",
  "chronique",
  "chroniques",
  "biographie",
  "autobiographie",
  "memoires",
  "thriller",
  "polar",
  "manga",
  "bande dessinee",
  "bandes dessinees",
]);

function isGenreWord(value: string): boolean {
  const normalized = normalizeText(value);
  return GENRE_WORDS.has(normalized) || normalized.startsWith("roman ");
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Drop trailing ISBD separators ("Zadig ;" → "Zadig"). Periods stay: they usually end an
 * abbreviation ("Pika éd.") or an ellipsis.
 */
function trimIsbdPunctuation(value: string): string {
  return value.replace(/[\s/:;,=]+$/, "");
}

function uniqueByText(values: readonly string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = normalizeText(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** ISBNs the record carries (010 ISBN, 073 EAN), normalized to ISBN-13. */
function recordIsbns(record: UnimarcRecord): string[] {
  return [...dataFields(record, "010"), ...dataFields(record, "073")]
    .flatMap((field) => subfieldValues(field, "a"))
    .filter((value) => isValidIsbn(value))
    .map((value) => normalizeIsbn(value));
}

/**
 * The 200 field in reading order, with ISBD punctuation:
 * "Le problème à trois corps" + $e "roman" + $h "1" → "Le problème à trois corps. 1", genre "Roman".
 */
function readTitle(field: UnimarcDataField | undefined): { title: string; genres: string[] } {
  let title = "";
  let previousCode = "";
  const genres: string[] = [];
  for (const { code, value } of field?.subfields ?? []) {
    const text = trimIsbdPunctuation(value);
    if (text === "" || (code !== "a" && title === "")) continue;
    switch (code) {
      case "a":
        title += title === "" ? text : ` ; ${text}`;
        break;
      case "e":
        if (isGenreWord(text)) genres.push(capitalize(text));
        else title += ` : ${text}`;
        break;
      case "h":
        title += `. ${text}`;
        break;
      case "i":
        title += previousCode === "h" ? `, ${text}` : `. ${text}`;
        break;
      default:
        continue; // $b material designation, $f/$g statements of responsibility…
    }
    previousCode = code;
  }
  return { title, genres };
}

function isComic(record: UnimarcRecord): boolean {
  const formHeading = dataFields(record, "608").some((field) =>
    subfieldValues(field, "a").some((value) => normalizeText(value) === "bandes dessinees"),
  );
  const comicsClass = dataFields(record, "686").some(
    (field) =>
      firstSubfield(field, "a") === COMICS_CLASS &&
      normalizeText(firstSubfield(field, "2") ?? "").includes("bibliographie nationale"),
  );
  return formHeading || comicsClass;
}

type Contributor = { name: string; roles: string[] };

/** "Le Tellier" + "Hervé" → "Hervé Le Tellier"; life dates ($f) and other additions are left out. */
function readContributor(field: UnimarcDataField): Contributor | null {
  const name = [firstSubfield(field, "b"), firstSubfield(field, "a")]
    .filter((part): part is string => part !== undefined)
    .join(" ");
  return name === "" ? null : { name, roles: subfieldValues(field, "4") };
}

/**
 * Authors of the text (and the scénariste and dessinateur of a comic). Translators,
 * prefacers, editors… only when nobody else is named: first people recorded without a
 * role, then anyone.
 */
function readAuthors(record: UnimarcRecord): string[] {
  const contributors = record.dataFields
    .filter((field) => PERSONAL_NAME_TAGS.has(field.tag))
    .map(readContributor)
    .filter((contributor): contributor is Contributor => contributor !== null);
  const comic = isComic(record);
  const creators = contributors.filter((contributor) =>
    contributor.roles.some(
      (role) => AUTHOR_ROLES.has(role) || (comic && role === ILLUSTRATOR_ROLE),
    ),
  );
  const uncoded = contributors.filter((contributor) => contributor.roles.length === 0);
  const chosen = [creators, uncoded, contributors].find((group) => group.length > 0) ?? [];
  return uniqueByText(chosen.map((contributor) => contributor.name));
}

function readFormGenres(record: UnimarcRecord): string[] {
  return dataFields(record, "608")
    .filter((field) => GENRE_THESAURI.has(normalizeText(firstSubfield(field, "2") ?? "")))
    .flatMap((field) => subfieldValues(field, "a"));
}

function toYear(text: string): number | undefined {
  const match = /\d{4}/.exec(text);
  if (!match) return undefined;
  const year = Number(match[0]);
  return year >= 1000 && year <= 2100 ? year : undefined;
}

/** 100$a positions 9–12 hold the first coded date ("20200803d2020    m  y0frey50      ba"). */
function codedYear(record: UnimarcRecord): number | undefined {
  const [general] = dataFields(record, "100");
  const data = general ? firstSubfield(general, "a") : undefined;
  return data ? toYear(data.slice(9, 13)) : undefined;
}

/** Publication statement: RDA 214 with ind2 0 (not printer/distributor), else ISBD 210. */
function imprintField(record: UnimarcRecord): UnimarcDataField | undefined {
  return (
    dataFields(record, "214").find((field) => field.ind2 === "0") ?? dataFields(record, "210")[0]
  );
}

function readPublisher(imprint: UnimarcDataField | undefined): string | undefined {
  const raw = imprint ? firstSubfield(imprint, "c") : undefined;
  const publisher = trimIsbdPunctuation((raw ?? "").replace(/[[\]]/g, "").trim());
  return publisher === "" ? undefined : capitalize(publisher);
}

/** "1 vol. (332 p.)", "1 volume/508 pages", "48 p." → page count. */
function readPageCount(record: UnimarcRecord): number | undefined {
  const [extent] = dataFields(record, "215");
  const text = extent ? firstSubfield(extent, "a") : undefined;
  const match = text ? /(\d+)\s*(?:p\.|pages?\b)/.exec(text) : null;
  const pages = match ? Number(match[1]) : 0;
  return pages >= 1 ? pages : undefined;
}

/**
 * The hit for `isbn` (normalized ISBN-13) from an SRU result: the record carrying that ISBN,
 * else the first record BnF matched. Null when there is no record or it has no title.
 */
export function mapBnfRecordsToHit(
  records: readonly UnimarcRecord[],
  isbn: string,
): BookCatalogHit | null {
  const record = records.find((candidate) => recordIsbns(candidate).includes(isbn)) ?? records[0];
  if (!record) return null;

  const { title, genres: titleGenres } = readTitle(dataFields(record, "200")[0]);
  if (title === "") return null;

  const hit: BookCatalogHit = { isbn, title };
  const authors = readAuthors(record);
  if (authors.length > 0) hit.author = authors.join(", ");
  const synopsis = dataFields(record, "330").flatMap((field) => subfieldValues(field, "a"))[0];
  if (synopsis) hit.synopsis = synopsis;
  const genres = uniqueByText([...titleGenres, ...readFormGenres(record)]);
  if (genres.length > 0) hit.genres = genres;
  const imprint = imprintField(record);
  const publicationYear =
    codedYear(record) ?? toYear(imprint ? (firstSubfield(imprint, "d") ?? "") : "");
  if (publicationYear !== undefined) hit.publicationYear = publicationYear;
  const publisher = readPublisher(imprint);
  if (publisher) hit.publisher = publisher;
  const pageCount = readPageCount(record);
  if (pageCount !== undefined) hit.pageCount = pageCount;
  return hit;
}
