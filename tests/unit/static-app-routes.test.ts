import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  APP_SHELL_GROUP,
  listStaticAppPages,
  listStaticAppRoutes,
  requestTimeApisIn,
} from "@/composition/static-app-routes";
import { LIBRARY_ENTRIES } from "@/components/nav-config";

/** 023 US3 (D4): the app-shell pages stored on the device when the service worker installs. */

const APP_DIR = join(process.cwd(), "src/app");

let fixture: string | null = null;

function tree(files: Record<string, string>): string {
  fixture = mkdtempSync(join(tmpdir(), "muni-routes-"));
  for (const [path, content] of Object.entries(files)) {
    const full = join(fixture, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return fixture;
}

afterEach(() => {
  if (fixture !== null) rmSync(fixture, { recursive: true, force: true });
  fixture = null;
});

describe("listStaticAppRoutes", () => {
  it("lists the app shell's pages, route groups stripped and dynamic segments skipped", () => {
    const app = tree({
      "(app)/page.tsx": "",
      "(app)/library/page.tsx": "",
      "(app)/(group)/souvenirs/page.tsx": "",
      "(app)/souvenirs/liste/page.tsx": "",
      "(app)/people/[id]/page.tsx": "",
      "(app)/fitness/exercises/[exerciseId]/progression/page.tsx": "",
      "(app)/catch/[...all]/page.tsx": "",
      "(app)/_private/page.tsx": "",
      "(app)/library/layout.tsx": "",
      "(app)/library/loading.tsx": "",
      "(auth)/sign-in/page.tsx": "",
      "envies/[token]/page.tsx": "",
      "page.tsx": "",
    });
    expect(listStaticAppRoutes(app)).toEqual(["/", "/library", "/souvenirs", "/souvenirs/liste"]);
  });

  it("gives today's prerendered set of the app shell (2026-12-17)", () => {
    // `next build` lists them as static (○); keep this list in step when a page is added.
    expect(listStaticAppRoutes(APP_DIR)).toEqual([
      "/",
      "/books",
      "/books/insights",
      "/fitness",
      "/fitness/exercises",
      "/fitness/history",
      "/fitness/sessions",
      "/fitness/settings",
      "/library",
      "/lists/books",
      "/lists/ideas",
      "/lists/movies",
      "/lists/recipes",
      "/lists/shopping",
      "/more",
      "/movies",
      "/movies/insights",
      "/music-practice",
      "/music-practice/apprentissage",
      "/music-practice/apprentissage/plan",
      "/music-practice/apprentissage/today",
      "/music-practice/compositions",
      "/music-practice/dj-sets",
      "/music/artists",
      "/music/tracks",
      "/people",
      "/places",
      "/plants",
      "/plants/potager",
      "/pratiques",
      "/progression",
      "/progression/objectifs/nouveau",
      "/progression/realisations",
      "/projects",
      "/recap",
      "/search",
      "/settings",
      // 028 T2822, until T2832.
      "/settings/essai-saisie",
      "/souvenirs",
      "/souvenirs/liste",
    ]);
  });

  it("includes the four bottom-bar tabs", () => {
    expect(listStaticAppRoutes(APP_DIR)).toEqual(
      expect.arrayContaining(["/", "/library", "/souvenirs", "/pratiques"]),
    );
  });

  it("includes every Bibliothèque entry, so a list opens from the device on 4G", () => {
    // Until 2026-12-17 the typed lists were one dynamic page (`/lists/[type]`), never stored in
    // advance: a tap on Idées waited for the network (2 s at best, after a deploy until it came).
    expect(listStaticAppRoutes(APP_DIR)).toEqual(
      expect.arrayContaining(LIBRARY_ENTRIES.map((entry) => entry.href)),
    );
  });

  it("finds nothing outside an app shell", () => {
    const app = tree({ "(auth)/sign-in/page.tsx": "" });
    expect(listStaticAppRoutes(app)).toEqual([]);
    expect(listStaticAppRoutes(join(app, "missing"))).toEqual([]);
  });
});

describe("stored pages are the same for every account", () => {
  /**
   * A stored page is served to whoever opens the app on this device: a page, or a layout above
   * it, that reads the request (cookies, headers, the query) would differ per account. Such a
   * page must leave the stored set (move it under a dynamic segment or out of the app shell).
   */
  it("no listed page or layout above it reads the request on the server", () => {
    const offenders = listStaticAppPages(APP_DIR).flatMap(({ route, files }) =>
      files
        .map((file) => ({ file, apis: requestTimeApisIn(readFileSync(file, "utf8")) }))
        .filter(({ apis }) => apis.length > 0)
        .map(({ file, apis }) => `${route}: ${file} uses ${apis.join(", ")}`),
    );
    expect(offenders).toEqual([]);
  });

  it("checks every layout from the root down to the page", () => {
    const pages = listStaticAppPages(APP_DIR);
    const library = pages.find((page) => page.route === "/library");
    expect(library?.files).toEqual([
      join(APP_DIR, "layout.tsx"),
      join(APP_DIR, APP_SHELL_GROUP, "layout.tsx"),
      join(APP_DIR, APP_SHELL_GROUP, "library", "page.tsx"),
    ]);
  });

  it("spots the request-time APIs", () => {
    expect(requestTimeApisIn(`import { cookies } from "next/headers";\nawait cookies();`)).toEqual([
      "cookies()",
    ]);
    expect(requestTimeApisIn("const h = await headers();")).toEqual(["headers()"]);
    expect(requestTimeApisIn("export default async function P({ searchParams }) {}")).toEqual([
      "searchParams",
    ]);
    expect(requestTimeApisIn(`export const dynamic = "force-dynamic";`)).toEqual([
      "dynamic = force-dynamic",
    ]);
    expect(requestTimeApisIn("await connection(); draftMode();")).toEqual([
      "draftMode()",
      "connection()",
    ]);
    // Client hooks read the query in the browser: the stored page stays the same.
    expect(requestTimeApisIn("const params = useSearchParams();")).toEqual([]);
    expect(requestTimeApisIn(`"use client";\nexport default function P() {}`)).toEqual([]);
  });
});
