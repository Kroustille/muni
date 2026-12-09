import type { MediaKind } from "@/domain/item";
import { parseReviewScoreOutOfTen } from "@/domain/catalog-rating";
import { movieCoverKeyToken } from "@/domain/cover-key";
import { isValidImdbId } from "@/domain/imdb";
import type { MovieCatalogDetail, MovieSearchHit } from "@/application/ports/movie-catalog-search";

/** Wikidata: film (Q11424), television series (Q5398426). */
export const WIKIDATA_FILM_QID = "Q11424";
export const WIKIDATA_SERIES_QID = "Q5398426";

/**
 * Instance-of (P31) classes read as a film. Many films are typed only with a subclass
 * of film (Le Voyage de Chihiro is an "anime film", Bakshi's Le Seigneur des anneaux an
 * "animated film"), so "film" alone misses them.
 */
export const WIKIDATA_FILM_CLASS_QIDS: readonly string[] = [
  WIKIDATA_FILM_QID,
  "Q24869", // feature film
  "Q202866", // animated film
  "Q29168811", // animated feature film
  "Q20650540", // anime film
  "Q24862", // short film
  "Q17517379", // animated short film
  "Q93204", // documentary film
  "Q506240", // television film
  "Q226730", // silent film
];

/** Instance-of (P31) classes read as a series. */
export const WIKIDATA_SERIES_CLASS_QIDS: readonly string[] = [
  WIKIDATA_SERIES_QID,
  "Q1259759", // miniseries
  "Q581714", // animated series
  "Q117467246", // animated television series
  "Q63952888", // anime television series
  "Q526877", // web series
  "Q1366112", // drama television series
];

/** Excluded instance-of targets (seasons, episodes, film series). */
const EXCLUDED_INSTANCE_QIDS = new Set([
  "Q3464665", // television season
  "Q21191270", // television episode
  "Q24856", // film series (collection)
]);

/** Review score by (P447) IMDb: the score most viewers know, preferred when present. */
const IMDB_REVIEWER_QID = "Q37312";

/** Labels read in this order: French, then the multilingual "mul" label, then English. */
export const WIKIDATA_LABEL_LANGUAGES = ["fr", "mul", "en"] as const;

const MAX_DIRECTOR_IDS = 3;
const MAX_CAST = 8;

export type WikidataEntity = {
  labels?: Record<string, { value?: string }>;
  descriptions?: Record<string, { value?: string }>;
  claims?: Record<string, WikidataClaim[]>;
};

type WikidataSnak = {
  datavalue?: {
    type?: string;
    value?: unknown;
  };
};

type WikidataClaim = {
  mainsnak?: WikidataSnak;
  rank?: string;
  qualifiers?: Record<string, WikidataSnak[]>;
};

export type WikidataEntitiesResponse = {
  entities?: Record<string, WikidataEntity | { missing?: string }>;
};

export type WikidataSearchResponse = {
  search?: Array<{ id?: string; label?: string; description?: string }>;
};

export type WikidataFullTextSearchResponse = {
  query?: { search?: Array<{ title?: string }> };
};

const ENTITY_ID_PATTERN = /^Q\d+$/;

function readLabel(entity: WikidataEntity): string | undefined {
  for (const language of WIKIDATA_LABEL_LANGUAGES) {
    const label = entity.labels?.[language]?.value?.trim();
    if (label) return label;
  }
  return undefined;
}

/** Claims that are not deprecated (deprecated ones are wrong or obsolete, e.g. postponed dates). */
function activeClaims(entity: WikidataEntity, property: string): WikidataClaim[] {
  return (entity.claims?.[property] ?? []).filter((claim) => claim.rank !== "deprecated");
}

function readEntityId(snak: WikidataSnak | undefined): string | undefined {
  const value = snak?.datavalue?.value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") {
    return value.id;
  }
  return undefined;
}

function entityIds(claims: WikidataClaim[]): string[] {
  const ids: string[] = [];
  for (const claim of claims) {
    const id = readEntityId(claim.mainsnak);
    if (id !== undefined && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function resolveMediaKind(entity: WikidataEntity): MediaKind | null {
  const instances = entityIds(activeClaims(entity, "P31"));
  if (instances.some((id) => EXCLUDED_INSTANCE_QIDS.has(id))) return null;
  if (instances.includes(WIKIDATA_SERIES_QID)) return "series";
  if (instances.includes(WIKIDATA_FILM_QID)) return "film";
  if (instances.some((id) => WIKIDATA_SERIES_CLASS_QIDS.includes(id))) return "series";
  if (instances.some((id) => WIKIDATA_FILM_CLASS_QIDS.includes(id))) return "film";
  return null;
}

function readImdbId(entity: WikidataEntity): string | undefined {
  for (const claim of activeClaims(entity, "P345")) {
    const value = claim.mainsnak?.datavalue?.value;
    if (typeof value === "string" && isValidImdbId(value)) {
      return value.trim();
    }
  }
  return undefined;
}

function earliestYear(claims: WikidataClaim[]): number | undefined {
  let earliest: number | undefined;
  for (const claim of claims) {
    const value = claim.mainsnak?.datavalue?.value;
    if (value && typeof value === "object" && "time" in value && typeof value.time === "string") {
      const match = value.time.match(/^\+?(\d{4})-/);
      if (!match) continue;
      const year = Number(match[1]);
      if (year >= 1000 && year <= 2100 && (earliest === undefined || year < earliest)) {
        earliest = year;
      }
    }
  }
  return earliest;
}

/**
 * First release: the earliest publication date (P577; claims are per country or
 * festival, in no particular order). Series usually carry a start time (P580) instead.
 */
function readReleaseYear(entity: WikidataEntity): number | undefined {
  return earliestYear(activeClaims(entity, "P577")) ?? earliestYear(activeClaims(entity, "P580"));
}

function reviewScore(claim: WikidataClaim): number | undefined {
  const value = claim.mainsnak?.datavalue?.value;
  if (typeof value === "string") return parseReviewScoreOutOfTen(value);
  if (typeof value === "number" && value >= 0 && value <= 10) return value;
  return undefined;
}

/** Review score (P444) on /10: IMDb's when present, else the first usable one. */
function readCatalogRating(entity: WikidataEntity): number | undefined {
  const claims = activeClaims(entity, "P444");
  const byImdb = claims.filter((claim) =>
    (claim.qualifiers?.P447 ?? []).some((snak) => readEntityId(snak) === IMDB_REVIEWER_QID),
  );
  for (const claim of [...byImdb, ...claims]) {
    const score = reviewScore(claim);
    if (score !== undefined) return score;
  }
  return undefined;
}

function directorIds(entity: WikidataEntity): string[] {
  return entityIds(activeClaims(entity, "P57")).slice(0, MAX_DIRECTOR_IDS);
}

function castIds(entity: WikidataEntity): string[] {
  return entityIds(activeClaims(entity, "P161")).slice(0, MAX_CAST);
}

/** Ids of the people (directors, then cast) whose labels a detail shows. */
export function collectDetailPersonIds(entity: WikidataEntity): string[] {
  const ids = directorIds(entity);
  for (const id of castIds(entity)) {
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function readPersonLabel(id: string, people: WikidataEntitiesResponse): string | undefined {
  const person = people.entities?.[id];
  if (!person || "missing" in person) return undefined;
  return readLabel(person as WikidataEntity);
}

function readDirector(
  entity: WikidataEntity,
  people: WikidataEntitiesResponse,
): string | undefined {
  for (const id of directorIds(entity)) {
    const label = readPersonLabel(id, people);
    if (label) return label;
  }
  return undefined;
}

function readCast(entity: WikidataEntity, people: WikidataEntitiesResponse): string[] {
  const names: string[] = [];
  for (const id of castIds(entity)) {
    const label = readPersonLabel(id, people);
    if (label && !names.includes(label)) names.push(label);
  }
  return names;
}

function readSynopsis(entity: WikidataEntity, preferredLang = "fr"): string | undefined {
  for (const claim of entity.claims?.P1922 ?? []) {
    const value = claim.mainsnak?.datavalue?.value;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed !== "") return trimmed;
    }
    if (value && typeof value === "object" && "text" in value && typeof value.text === "string") {
      const trimmed = value.text.trim();
      if (trimmed !== "") return trimmed;
    }
  }
  const desc = entity.descriptions?.[preferredLang]?.value?.trim();
  if (desc) return desc;
  return entity.descriptions?.en?.value?.trim() || undefined;
}

export function mapEntityToMovieHit(
  entity: WikidataEntity,
  wikidataId: string,
): MovieSearchHit | null {
  const mediaKind = resolveMediaKind(entity);
  if (mediaKind === null) return null;
  const title = readLabel(entity);
  if (!title) return null;

  const hit: MovieSearchHit = {
    wikidataId,
    title,
    mediaKind,
    coverKey: movieCoverKeyToken(wikidataId),
  };
  const imdbId = readImdbId(entity);
  if (imdbId) hit.imdbId = imdbId;
  const releaseYear = readReleaseYear(entity);
  if (releaseYear !== undefined) hit.releaseYear = releaseYear;
  const catalogRating = readCatalogRating(entity);
  if (catalogRating !== undefined) hit.catalogRating = catalogRating;
  return hit;
}

/**
 * @param people wbgetentities labels for {@link collectDetailPersonIds}; director and
 *   cast are left out without it (the film's own response does not carry their names).
 */
export function mapEntityToMovieDetail(
  entity: WikidataEntity,
  wikidataId: string,
  people?: WikidataEntitiesResponse,
): MovieCatalogDetail | null {
  const hit = mapEntityToMovieHit(entity, wikidataId);
  if (hit === null) return null;
  const detail: MovieCatalogDetail = { ...hit };
  const synopsis = readSynopsis(entity);
  if (synopsis) detail.synopsis = synopsis;
  if (people) {
    const director = readDirector(entity, people);
    if (director) detail.director = director;
    const cast = readCast(entity, people);
    if (cast.length > 0) detail.cast = cast;
  }
  return detail;
}

export function mapEntitiesResponseToHits(
  response: WikidataEntitiesResponse,
  ids: string[],
): MovieSearchHit[] {
  const hits: MovieSearchHit[] = [];
  const entities = response.entities ?? {};
  for (const id of ids) {
    const raw = entities[id];
    if (!raw || "missing" in raw || !("labels" in raw || "claims" in raw)) continue;
    const hit = mapEntityToMovieHit(raw as WikidataEntity, id);
    if (hit) hits.push(hit);
  }
  return hits;
}

export function mapSearchResponseIds(response: WikidataSearchResponse): string[] {
  const ids: string[] = [];
  for (const entry of response.search ?? []) {
    if (typeof entry.id === "string" && ENTITY_ID_PATTERN.test(entry.id)) {
      ids.push(entry.id);
    }
  }
  return ids;
}

/** Item ids from a `list=search` (full-text) response, whose page titles are the ids. */
export function mapFullTextSearchResponseIds(response: WikidataFullTextSearchResponse): string[] {
  const ids: string[] = [];
  for (const entry of response.query?.search ?? []) {
    if (typeof entry.title === "string" && ENTITY_ID_PATTERN.test(entry.title)) {
      ids.push(entry.title);
    }
  }
  return ids;
}

/** The entity with this id in a wbgetentities response, or null when it is missing. */
export function readEntityFromResponse(
  response: WikidataEntitiesResponse,
  wikidataId: string,
): WikidataEntity | null {
  const entity = response.entities?.[wikidataId];
  if (!entity || "missing" in entity) return null;
  return entity as WikidataEntity;
}

export function mapEntityResponseToDetail(
  response: WikidataEntitiesResponse,
  wikidataId: string,
  people?: WikidataEntitiesResponse,
): MovieCatalogDetail | null {
  const entity = readEntityFromResponse(response, wikidataId);
  if (entity === null) return null;
  return mapEntityToMovieDetail(entity, wikidataId, people);
}
