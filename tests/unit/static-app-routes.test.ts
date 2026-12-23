import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  APP_SHELL_GROUP,
  listDynamicAppPages,
  listDynamicAppRoutes,
  listStaticAppPages,
  listStaticAppRoutes,
  requestTimeApisIn,
  shellObstaclesIn,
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

describe("listDynamicAppRoutes (one shell each, 2026-12-23)", () => {
  it("lists the app shell's routes with a dynamic segment, and nothing outside", () => {
    const app = tree({
      "(app)/page.tsx": "",
      "(app)/(group)/souvenirs/[id]/page.tsx": "",
      "(app)/people/[id]/page.tsx": "",
      "(app)/fitness/exercises/[exerciseId]/progression/page.tsx": "",
      "(app)/[id]/_private/page.tsx": "",
      "(auth)/invite/[id]/page.tsx": "",
      "envies/[token]/page.tsx": "",
    });
    expect(listDynamicAppRoutes(app)).toEqual([
      "/fitness/exercises/[exerciseId]/progression",
      "/people/[id]",
      "/souvenirs/[id]",
    ]);
  });

  it("gives today's detail pages", () => {
    // A new one is stored and walked offline by itself (offline-details.spec.ts): list it here,
    // and give that spec something of its kind to open.
    expect(listDynamicAppRoutes(APP_DIR)).toEqual([
      "/fitness/exercises/[exerciseId]/progression",
      "/fitness/sessions/[id]",
      "/fitness/workout/[id]",
      "/items/[id]",
      "/music-practice/apprentissage/exercises/[id]",
      "/music-practice/apprentissage/pieces/[id]",
      "/music-practice/compositions/[id]",
      "/music-practice/dj-sets/[id]",
      "/people/[id]",
      "/places/[id]",
      "/plants/[id]",
      "/plants/potager/[id]",
      "/progression/objectifs/[id]",
      "/progression/realisations/[id]",
      "/projects/[id]",
      "/souvenirs/[id]",
    ]);
  });

  it("fails for a shape no shell can fill, rather than ship a page that never opens offline", () => {
    for (const path of ["all/[...all]", "maybe/[[...all]]", "people/[id]/photos/[photo]"]) {
      const app = tree({ [`(app)/${path}/page.tsx`]: "" });
      expect(() => listDynamicAppRoutes(app), path).toThrow(/can't open offline/);
      rmSync(app, { recursive: true, force: true });
    }
  });
});

describe("a shell stands for every id of its route", () => {
  it("every dynamic page draws in the browser, and takes nothing of the request but its id", () => {
    const offenders = listDynamicAppPages(APP_DIR).flatMap(({ route, file, files }) => [
      ...shellObstaclesIn(readFileSync(file, "utf8")).map((why) => `${route}: ${why}`),
      ...files.flatMap((layout) =>
        requestTimeApisIn(readFileSync(layout, "utf8")).map((api) => `${route}: ${layout} ${api}`),
      ),
    ]);
    expect(offenders).toEqual([]);
  });

  it("spots a page that couldn't have a shell", () => {
    const client = '"use client";\nexport default function P() {';
    expect(shellObstaclesIn(`${client} useSearchParams(); }`)).toEqual([]);
    expect(shellObstaclesIn("export default async function P({ params }) {}")).toEqual([
      'no "use client"',
    ]);
    expect(
      shellObstaclesIn('"use client";\nexport default function P({ searchParams }) {}'),
    ).toEqual(["searchParams"]);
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
