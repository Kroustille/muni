import { describe, expect, it, vi } from "vitest";

import { createHttpQuickAddCatalog } from "@/application/quick-add/quick-add-catalog";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createHttpQuickAddCatalog", () => {
  it("calls Muni's own routes and forwards the abort signal", async () => {
    const fetchFn = vi.fn(async () =>
      json(200, { results: [{ isbn: "9782070612758", title: "A" }] }),
    );
    const catalog = createHttpQuickAddCatalog({ fetch: fetchFn as unknown as typeof fetch });
    const controller = new AbortController();
    const hits = await catalog.searchBooks("petit prince", controller.signal);
    expect(hits).toHaveLength(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/books/search?q=petit%20prince");
    expect(init.signal).toBe(controller.signal);
    expect(init.credentials).toBe("include");
  });

  it("routes each search to its endpoint", async () => {
    const fetchFn = vi.fn(async () => json(200, { results: [] }));
    const catalog = createHttpQuickAddCatalog({
      fetch: fetchFn as unknown as typeof fetch,
      baseUrl: "",
    });
    await catalog.searchMovies("dune");
    await catalog.searchArtists("stromae");
    await catalog.searchTracks("papaoutai");
    const urls = fetchFn.mock.calls.map((call) => (call as unknown as [string])[0]);
    expect(urls).toEqual([
      "/api/movies/search?q=dune",
      "/api/music/artists/search?q=stromae",
      "/api/music/tracks/search?q=papaoutai",
    ]);
  });

  it("maps an unknown ISBN or film to null and rethrows provider errors", async () => {
    const notFound = createHttpQuickAddCatalog({
      fetch: (async () => json(404, { error: "not_found" })) as unknown as typeof fetch,
    });
    expect(await notFound.lookupIsbn("9782070612758")).toBeNull();
    expect(await notFound.movieDetail("Q1")).toBeNull();

    const failing = createHttpQuickAddCatalog({
      fetch: (async () => json(502, { error: "provider_error" })) as unknown as typeof fetch,
    });
    await expect(failing.lookupIsbn("9782070612758")).rejects.toMatchObject({
      code: "provider_error",
    });
    await expect(failing.movieDetail("Q1")).rejects.toMatchObject({ code: "provider_error" });
    await expect(failing.searchBooks("x")).rejects.toMatchObject({ code: "provider_error" });
  });

  it("returns the full record for a known ISBN", async () => {
    const catalog = createHttpQuickAddCatalog({
      fetch: (async () =>
        json(200, { isbn: "9782070612758", title: "Le Petit Prince" })) as unknown as typeof fetch,
    });
    expect(await catalog.lookupIsbn("9782070612758")).toEqual({
      isbn: "9782070612758",
      title: "Le Petit Prince",
    });
  });
});
