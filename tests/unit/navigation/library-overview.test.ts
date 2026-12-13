import { describe, expect, it } from "vitest";

import { emptyLibraryOverview, libraryOverview } from "@/application/library/library-overview";
import { libraryStatusLine } from "@/components/hub/library-status-line";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

let counter = 0;

function item(input: Partial<NewItemInput> & Pick<NewItemInput, "type">): Item {
  counter += 1;
  return newItem({
    id: `00000000-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`,
    title: `Item ${counter}`,
    createdAt: "2026-12-01T00:00:00.000Z",
    ...(input.type === "music_track" ? { artist: "Artiste" } : {}),
    ...(input.type === "idea" ? { notes: "Une idée" } : {}),
    ...input,
  });
}

const books = (status: "to_read" | "reading" | "read" | "paused", n: number) =>
  Array.from({ length: n }, () => item({ type: "book", status }));

describe("libraryOverview (016 ui-routes « Bibliothèque »)", () => {
  it("counts every list and the one status its line names", () => {
    const overview = libraryOverview([
      ...books("read", 24),
      ...books("reading", 2),
      ...books("paused", 1),
      item({ type: "movie", mediaKind: "series", status: "in_progress" }),
      item({ type: "movie", mediaKind: "series", status: "paused" }),
      item({ type: "movie", mediaKind: "film", status: "watched" }),
      item({ type: "music_artist" }),
      item({ type: "music_track", status: "to_listen" }),
      item({ type: "music_track", status: "listened" }),
      item({ type: "recipe" }),
      item({ type: "shopping" }),
      item({ type: "shopping" }),
      item({ type: "shopping", checked: true }),
      item({ type: "idea" }),
    ]);

    expect(overview.book).toEqual({ total: 27, highlight: 2 });
    expect(overview.movie).toEqual({ total: 3, highlight: 1 });
    expect(overview.music_artist).toEqual({ total: 1, highlight: 0 });
    expect(overview.music_track).toEqual({ total: 2, highlight: 1 });
    expect(overview.recipe).toEqual({ total: 1, highlight: 0 });
    expect(overview.shopping).toEqual({ total: 3, highlight: 2 });
    expect(overview.idea).toEqual({ total: 1, highlight: 0 });
  });

  it("starts at zero for every list", () => {
    expect(libraryOverview([])).toEqual(emptyLibraryOverview());
  });
});

describe("libraryStatusLine", () => {
  const line = (items: Item[], key: Parameters<typeof libraryStatusLine>[0]) =>
    libraryStatusLine(key, libraryOverview(items));

  it("stays blank until the device store answers", () => {
    expect(libraryStatusLine("books", null)).toBe("");
  });

  it("reads « Liste vide » for an empty list", () => {
    for (const key of ["books", "movies", "artists", "tracks", "recipes", "shopping"] as const) {
      expect(line([], key)).toBe("Liste vide");
    }
  });

  it("names the books in progress next to the total", () => {
    expect(line([...books("read", 25), ...books("reading", 2)], "books")).toBe(
      "27 livres · 2 en cours",
    );
    expect(line(books("reading", 1), "books")).toBe("1 livre · 1 en cours");
    expect(line(books("read", 3), "books")).toBe("3 livres");
  });

  it("names the series in progress", () => {
    const watched = Array.from({ length: 13 }, () =>
      item({ type: "movie", mediaKind: "film", status: "watched" }),
    );
    const series = item({ type: "movie", mediaKind: "series", status: "in_progress" });
    expect(line([...watched, series], "movies")).toBe("14 · 1 série en cours");
    expect(line([series, { ...series, id: "other" }], "movies")).toBe("2 · 2 séries en cours");
    expect(line(watched, "movies")).toBe("13 films et séries");
  });

  it("counts the tracks still to listen to, else all of them", () => {
    const toListen = Array.from({ length: 4 }, () =>
      item({ type: "music_track", status: "to_listen" }),
    );
    const listened = item({ type: "music_track", status: "listened" });
    expect(line([...toListen, listened], "tracks")).toBe("4 à écouter");
    expect(line([listened], "tracks")).toBe("1 morceau");
  });

  it("counts what is left to buy", () => {
    const toBuy = Array.from({ length: 5 }, () => item({ type: "shopping" }));
    const inCart = item({ type: "shopping", checked: true });
    expect(line([...toBuy, inCart], "shopping")).toBe("5 à acheter");
    expect(line([inCart], "shopping")).toBe("Tout est dans le panier");
  });

  it("gives plain totals for artists, recipes and ideas", () => {
    expect(line([item({ type: "music_artist" }), item({ type: "music_artist" })], "artists")).toBe(
      "2 artistes",
    );
    expect(line([item({ type: "recipe" })], "recipes")).toBe("1 recette");
    expect(line([item({ type: "idea" }), item({ type: "idea" })], "ideas")).toBe("2 idées");
  });
});
