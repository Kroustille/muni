import { describe, expect, it } from "vitest";

import { rankMusicTrackSearchCandidates } from "@/domain/music-track-search-ranking";

type Candidate = { id: string; title: string; artist: string; score: number; releaseCount: number };

const candidate = (id: string, overrides: Partial<Candidate> = {}): Candidate => ({
  id,
  title: "Get Lucky",
  artist: `Artist ${id}`,
  score: 100,
  releaseCount: 1,
  ...overrides,
});

const ids = (candidates: Candidate[]): string[] => candidates.map((c) => c.id);

describe("rankMusicTrackSearchCandidates", () => {
  it("breaks score ties with the recording on the most releases", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("cover", { releaseCount: 1 }),
        candidate("knopfler", { releaseCount: 20 }),
        candidate("daft-punk", { releaseCount: 35 }),
      ],
      20,
    );
    expect(ids(ranked)).toEqual(["daft-punk", "knopfler", "cover"]);
  });

  it("keeps a higher score ahead of a more released recording", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("album-version", { score: 80, releaseCount: 169 }),
        candidate("radio-edit", { score: 100, releaseCount: 3 }),
      ],
      20,
    );
    expect(ids(ranked)).toEqual(["radio-edit", "album-version"]);
  });

  it("keeps provider order when score and release count tie", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [candidate("a"), candidate("b"), candidate("c")],
      20,
    );
    expect(ids(ranked)).toEqual(["a", "b", "c"]);
  });

  it("keeps one recording per song (same title and artist, ignoring case, accents, apostrophes)", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("live", { title: "J'en ai marre", artist: "Alizée", releaseCount: 1 }),
        candidate("single", { title: "J’en ai Marre", artist: "Alizee", releaseCount: 12 }),
        candidate("other-artist", { title: "J'en ai marre", artist: "Mistinguett" }),
      ],
      20,
    );
    expect(ids(ranked)).toEqual(["single", "other-artist"]);
  });

  it("ignores invisible characters when merging (live data has 'A\\u{E0031}ngèle')", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("clean", { title: "Balance ton quoi", artist: "Angèle", releaseCount: 41 }),
        candidate("tagged", { title: "Balance ton quoi", artist: "A\u{E0031}ngèle" }),
      ],
      20,
    );
    expect(ids(ranked)).toEqual(["clean"]);
  });

  it("drops candidates without a title or an artist (a track needs both)", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("no-artist", { artist: " " }),
        candidate("no-title", { title: "" }),
        candidate("ok"),
      ],
      20,
    );
    expect(ids(ranked)).toEqual(["ok"]);
  });

  it("applies the limit after dropping and merging", () => {
    const ranked = rankMusicTrackSearchCandidates(
      [
        candidate("dup-1", { artist: "Stromae" }),
        candidate("dup-2", { artist: "Stromae" }),
        candidate("no-artist", { artist: "" }),
        candidate("b"),
        candidate("c"),
      ],
      2,
    );
    expect(ids(ranked)).toEqual(["dup-1", "b"]);
  });
});
