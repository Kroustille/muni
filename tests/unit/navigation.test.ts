import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

import {
  MUSIC_PRACTICE_TABS,
  PROGRESSION_TABS,
  SOUVENIRS_TABS,
} from "@/components/hub-tabs-config";
import {
  BOTTOM_NAV_END,
  BOTTOM_NAV_START,
  LIBRARY_ENTRIES,
  LIBRARY_INSIGHTS,
  LIBRARY_NAV,
  MEMORIES_NAV,
  MORE_ENTRIES,
  MORE_NAV,
  SEARCH_NAV,
  SIDEBAR_MORE_ENTRIES,
  TODAY_NAV,
  libraryEntryForItemType,
  matchesSection,
} from "@/components/nav-config";
import type { ItemType } from "@/domain/item";

const APP_DIR = join(process.cwd(), "src/app/(app)");

/** Static page routes of the signed-in app (dynamic segments are reached from their lists). */
function staticRoutes(dir = APP_DIR): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith("[") ? [] : staticRoutes(full);
    if (name !== "page.tsx") return [];
    const route = relative(APP_DIR, dir).split(sep).join("/");
    return [`/${route}`.replace(/\/$/, "") || "/"];
  });
}

/** /lists/[type] serves these typed lists (see isListRoute). */
const LIST_PAGES = ["/lists/shopping", "/lists/books", "/lists/movies", "/lists/recipes"];

/** Every page a link can point to: static pages plus the typed lists. */
function knownRoutes(): string[] {
  return [...staticRoutes(), ...LIST_PAGES];
}

const BOTTOM = [...BOTTOM_NAV_START, ...BOTTOM_NAV_END];

/** Pages whose only purpose is to redirect to another route. */
const REDIRECTS: Record<string, string> = {
  "/books": "/lists/books",
  "/movies": "/lists/movies",
  "/music-practice": "/music-practice/compositions",
};

/**
 * Pages one level below a section (third tap), with the section page that links to them.
 * Adding a page means wiring an entry point here or in nav-config.
 */
const SUBPAGES: Record<string, string> = {
  "/fitness/history": "/fitness",
  "/fitness/sessions": "/fitness",
  "/plants/potager": "/plants",
  "/progression/realisations": "/progression",
  "/music-practice/apprentissage/plan": "/music-practice/apprentissage",
  "/music-practice/apprentissage/today": "/music-practice/apprentissage",
};

describe("bottom navigation (016)", () => {
  it("has Aujourd'hui · Bibliothèque · (+) · Souvenirs · Plus", () => {
    expect(BOTTOM_NAV_START.map((d) => d.href)).toEqual(["/", "/bibliotheque"]);
    expect(BOTTOM_NAV_END.map((d) => d.href)).toEqual(["/souvenirs", "/plus"]);
    expect(BOTTOM.map((d) => d.labelKey)).toEqual([
      "nav.today",
      "nav.library",
      "memories.nav",
      "nav.more",
    ]);
  });

  it("keeps sections apart: /music is the library, /music-practice is Plus", () => {
    expect(matchesSection("/music/tracks", "/music")).toBe(true);
    expect(matchesSection("/music-practice/dj-sets", "/music")).toBe(false);
    expect(LIBRARY_NAV.match("/items/abc")).toBe(true);
    expect(MORE_NAV.match("/music-practice/dj-sets/abc")).toBe(true);
    expect(MORE_NAV.match("/fitness/settings")).toBe(true);
    expect(MEMORIES_NAV.match("/souvenirs/liste")).toBe(true);
    expect(TODAY_NAV.match("/search")).toBe(false);
  });

  it("highlights exactly one slot on every page", () => {
    for (const route of knownRoutes()) {
      const active = BOTTOM.filter((d) => d.match(route)).map((d) => d.href);
      expect(active, route).toHaveLength(1);
    }
  });
});

describe("reachability on mobile", () => {
  const firstTap = new Set(BOTTOM.map((d) => d.href));
  const secondTap = new Set([
    ...LIBRARY_ENTRIES.map((e) => e.href),
    ...LIBRARY_INSIGHTS.map((e) => e.href),
    ...MORE_ENTRIES.map((e) => e.href),
    ...SOUVENIRS_TABS.map((tab) => tab.href),
    ...PROGRESSION_TABS.map((tab) => tab.href),
  ]);
  const withinTwoTaps = (route: string) => firstTap.has(route) || secondTap.has(route);
  const musicPracticeTabs = new Set(MUSIC_PRACTICE_TABS.map((tab) => tab.href));

  it("puts every section at most two taps away", () => {
    for (const route of knownRoutes()) {
      if (route in REDIRECTS || route in SUBPAGES) continue;
      // Music practice tabs sit on the page the Plus entry opens (redirect to the first tab).
      if (musicPracticeTabs.has(route)) continue;
      expect(withinTwoTaps(route), `${route} has no entry point`).toBe(true);
    }
  });

  it("gives the previously orphaned pages an entry point", () => {
    expect(secondTap.has("/books/insights")).toBe(true);
    expect(secondTap.has("/movies/insights")).toBe(true);
    expect(secondTap.has("/fitness/settings")).toBe(true);
  });

  it("hangs sub-pages and redirects under reachable sections", () => {
    for (const parent of Object.values(SUBPAGES)) {
      const section = REDIRECTS[parent] ?? parent;
      expect(withinTwoTaps(section) || musicPracticeTabs.has(section), parent).toBe(true);
    }
    expect(musicPracticeTabs.has(REDIRECTS["/music-practice"]!)).toBe(true);
    expect(secondTap.has("/music-practice")).toBe(true);
  });

  it("lists only existing routes", () => {
    const routes = new Set(knownRoutes());
    for (const href of [...firstTap, ...secondTap]) expect(routes.has(href), href).toBe(true);
  });
});

describe("library entries", () => {
  it("cover each item type once, so detail pages know their list", () => {
    const types: ItemType[] = [
      "book",
      "movie",
      "music_artist",
      "music_track",
      "recipe",
      "shopping",
    ];
    expect(LIBRARY_ENTRIES.map((e) => e.itemType).sort()).toEqual([...types].sort());
    expect(libraryEntryForItemType("book").href).toBe("/lists/books");
    expect(libraryEntryForItemType("music_track").href).toBe("/music/tracks");
  });
});

describe("desktop sidebar", () => {
  it("pins search at the top and lists each Plus page once", () => {
    expect(SEARCH_NAV.href).toBe("/search");
    expect(SEARCH_NAV.match("/search")).toBe(true);
    const sidebarHrefs = SIDEBAR_MORE_ENTRIES.map((entry) => entry.href);
    expect(sidebarHrefs).not.toContain("/search");
    expect(sidebarHrefs).not.toContain("/fitness/settings");
    expect([...sidebarHrefs, SEARCH_NAV.href, "/fitness/settings"].sort()).toEqual(
      MORE_ENTRIES.map((entry) => entry.href).sort(),
    );
  });
});
