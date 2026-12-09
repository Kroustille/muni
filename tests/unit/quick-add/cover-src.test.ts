import { describe, expect, it } from "vitest";

import type { CatalogHit } from "@/application/quick-add/quick-add-query";
import { catalogHitCoverSrc } from "@/components/quick-add/cover-src";

describe("catalogHitCoverSrc", () => {
  it("asks the same-origin covers route for a book hit, its coverKey first", () => {
    const withKey: CatalogHit = {
      kind: "book",
      key: "book:9782246831761",
      hit: { isbn: "9782246831761", title: "Jacaranda", coverKey: "olcover:12345" },
    };
    const src = catalogHitCoverSrc(withKey);
    expect(src).toMatch(/^\/api\/covers\//);
    expect(src).toContain("12345");

    const isbnOnly: CatalogHit = {
      kind: "book",
      key: "book:9782246831761",
      hit: { isbn: "9782246831761", title: "Jacaranda" },
    };
    expect(catalogHitCoverSrc(isbnOnly)).toContain("9782246831761");
  });

  it("finds a poster for a film hit from its Wikidata coverKey", () => {
    const hit: CatalogHit = {
      kind: "movie",
      key: "movie:Q193048",
      hit: { wikidataId: "Q193048", title: "Amélie", mediaKind: "film", coverKey: "qid:Q193048" },
    };
    expect(catalogHitCoverSrc(hit)).toContain("Q193048");
  });

  it("makes no request for music", () => {
    const hit: CatalogHit = {
      kind: "music_artist",
      key: "artist:a74b1b7f-71a5-4011-9441-d0b5e4122711",
      hit: { musicBrainzArtistId: "a74b1b7f-71a5-4011-9441-d0b5e4122711", name: "Radiohead" },
    };
    expect(catalogHitCoverSrc(hit)).toBeNull();
  });
});
