import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  collectDetailPersonIds,
  mapEntityResponseToDetail,
  mapEntityToMovieHit,
  mapEntitiesResponseToHits,
  mapFullTextSearchResponseIds,
  mapSearchResponseIds,
} from "@/adapters/wikidata/wikidata-movie-mapper";

type EntitiesResponse = Parameters<typeof mapEntitiesResponseToHits>[0];
type Entity = Parameters<typeof mapEntityToMovieHit>[0];

function loadFixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(join(__dirname, "../fixtures/wikidata", name), "utf8")) as T;
}

/** Live wbgetentities shapes (Dec 2026, trimmed to the mapped claims). */
const live = loadFixture<EntitiesResponse>("live-entities.json");
const peopleLabels = loadFixture<EntitiesResponse>("live-people-labels.json");

function liveEntity(id: string): Entity {
  return live.entities?.[id] as Entity;
}

describe("wikidata movie mapper", () => {
  it("maps a film entity to a search hit", () => {
    expect(mapEntitiesResponseToHits(live, ["Q484048"])).toEqual([
      {
        wikidataId: "Q484048",
        title: "Le Fabuleux Destin d'Amélie Poulain",
        imdbId: "tt0211915",
        releaseYear: 2001,
        catalogRating: 8.1,
        mediaKind: "film",
        coverKey: "qid:Q484048",
      },
    ]);
  });

  it("gives every hit the poster key of its entity (016 covers)", () => {
    const hits = mapEntitiesResponseToHits(live, ["Q20856802", "Q108839994"]);
    expect(hits.map((hit) => hit.coverKey)).toEqual(["qid:Q20856802", "qid:Q108839994"]);
  });

  it("uses the multilingual (mul) label when the film has no French label", () => {
    // Wikidata now stores a title shared by all languages once, under "mul".
    const hits = mapEntitiesResponseToHits(live, ["Q20856802", "Q108839994"]);
    expect(hits.map((hit) => [hit.wikidataId, hit.title, hit.mediaKind])).toEqual([
      ["Q20856802", "La La Land", "film"],
      ["Q108839994", "Oppenheimer", "film"],
    ]);
  });

  it("prefers the French label over the mul one", () => {
    expect(mapEntityToMovieHit(liveEntity("Q109228991"), "Q109228991")?.title).toBe(
      "Dune : Deuxième partie",
    );
  });

  it("recognises animated, anime and miniseries classes", () => {
    const hits = mapEntitiesResponseToHits(live, ["Q155653", "Q378913", "Q7098548"]);
    expect(hits.map((hit) => [hit.title, hit.mediaKind])).toEqual([
      ["Le Voyage de Chihiro", "film"],
      ["Le Seigneur des anneaux", "film"],
      ["Oppenheimer", "series"],
    ]);
  });

  it("maps a television series and dates it from its start time", () => {
    const hit = mapEntityToMovieHit(liveEntity("Q104082429"), "Q104082429");
    expect(hit).toMatchObject({ title: "Lupin", mediaKind: "series", releaseYear: 2021 });
  });

  it("takes the earliest release, ignoring deprecated (postponed) dates", () => {
    // La La Land lists its 2017 German release first; Dune's 2023 dates were postponed.
    expect(mapEntityToMovieHit(liveEntity("Q20856802"), "Q20856802")?.releaseYear).toBe(2016);
    expect(mapEntityToMovieHit(liveEntity("Q109228991"), "Q109228991")?.releaseYear).toBe(2024);
  });

  it("prefers the IMDb review score and rescales other scores to /10", () => {
    const rating = (id: string) => mapEntityToMovieHit(liveEntity(id), id)?.catalogRating;
    expect(rating("Q20856802")).toBe(8); // IMDb 8.0/10, listed after Rotten Tomatoes 8.7/10
    expect(rating("Q119998666")).toBe(7.5); // 96% skipped, 75/100
    expect(rating("Q104082429")).toBe(7.9); // 98% skipped, 79/100 (not "2/5" read as 2/10)
    expect(rating("Q378913")).toBe(5.5); // 48% skipped
  });

  it("filters out television episodes", () => {
    const payload = loadFixture<EntitiesResponse>("episode-entity.json");
    expect(mapEntitiesResponseToHits(payload, ["Q1234567"])).toEqual([]);
  });

  it("filters out entities that are neither films nor series", () => {
    expect(mapEntitiesResponseToHits(live, ["Q65"])).toEqual([]);
  });

  it("reads director and cast names from a separate labels response", () => {
    const detail = mapEntityResponseToDetail(live, "Q20856802", peopleLabels);
    expect(detail).toMatchObject({
      title: "La La Land",
      synopsis: "film de Damien Chazelle, sorti en 2016",
      director: "Damien Chazelle",
      cast: ["Emma Stone", "J. K. Simmons", "Finn Wittrock"],
    });
  });

  it("leaves director and cast out when their labels are unavailable", () => {
    const detail = mapEntityResponseToDetail(live, "Q20856802");
    expect(detail?.director).toBeUndefined();
    expect(detail?.cast).toBeUndefined();
  });

  it("collects the director and cast ids whose labels a detail needs", () => {
    expect(collectDetailPersonIds(liveEntity("Q20856802"))).toEqual([
      "Q18350026",
      "Q147077",
      "Q150482",
      "Q5450687",
    ]);
    // Bakshi's film has an "unknown value" cast claim, which has no id.
    expect(collectDetailPersonIds(liveEntity("Q378913"))).toEqual(["Q315441"]);
  });

  it("extracts wbsearchentities result ids", () => {
    const payload = loadFixture<Parameters<typeof mapSearchResponseIds>[0]>(
      "live-search-la-la-land.json",
    );
    expect(mapSearchResponseIds(payload)).toEqual([
      "Q65",
      "Q783166",
      "Q20856802",
      "Q114545368",
      "Q6463315",
    ]);
    expect(
      mapSearchResponseIds({ search: [{ id: "Q1" }, { id: "invalid" }, { label: "x" }] }),
    ).toEqual(["Q1"]);
  });

  it("extracts full-text search result ids", () => {
    const payload = loadFixture<Parameters<typeof mapFullTextSearchResponseIds>[0]>(
      "live-fulltext-dune-deuxieme-partie.json",
    );
    expect(mapFullTextSearchResponseIds(payload)).toEqual(["Q109228991"]);
    expect(
      mapFullTextSearchResponseIds({ query: { search: [{ title: "Property:P31" }, {}] } }),
    ).toEqual([]);
  });

  it("returns null when label is missing", () => {
    expect(mapEntityToMovieHit({ claims: { P31: [] } }, "Q1")).toBeNull();
  });
});
