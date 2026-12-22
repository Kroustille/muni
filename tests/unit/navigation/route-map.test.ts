import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

import { PLANTS_TABS, SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import {
  CARNET_ENTRIES,
  LIBRARY_ENTRIES,
  LIBRARY_NAV,
  LIBRARY_SEARCH,
  LOOK_BACK_ENTRIES,
  MEMORIES_NAV,
  NAV_SLOTS,
  PRACTICE_ENTRIES,
  PRACTICES_NAV,
  ROUTE_ENTRY_POINTS,
  SETTINGS_LINK,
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

/** Every page a link can point to (the typed lists are static pages, one per type). */
const KNOWN_ROUTES = staticRoutes();

/** Top-level destinations of the contract (amended 2026-12-10; 017's Personnes and Lieux). */
const TOP_LEVEL = [
  "/",
  "/settings",
  "/library",
  "/search",
  "/lists/books",
  "/lists/movies",
  "/music/artists",
  "/music/tracks",
  "/lists/recipes",
  "/lists/shopping",
  "/lists/ideas",
  "/souvenirs",
  "/souvenirs/liste",
  "/progression",
  "/progression/realisations",
  "/books/insights",
  "/movies/insights",
  "/people",
  "/places",
  "/pratiques",
  "/fitness",
  "/music-practice",
  "/plants",
  "/projects",
];

const firstTap = new Set(NAV_SLOTS.map((slot) => slot.href));
/** What the slot pages link to: Réglages, hub rows, the library search, the Souvenirs tabs. */
const secondTap = new Set([
  SETTINGS_LINK.href,
  LIBRARY_SEARCH.href,
  ...LIBRARY_ENTRIES.map((entry) => entry.href),
  ...LOOK_BACK_ENTRIES.map((entry) => entry.href),
  ...CARNET_ENTRIES.map((entry) => entry.href),
  ...PRACTICE_ENTRIES.map((entry) => entry.href),
  ...SOUVENIRS_TABS.map((tab) => tab.href),
]);
const withinTwoTaps = (route: string) => firstTap.has(route) || secondTap.has(route);

/** Follows ROUTE_ENTRY_POINTS up to a page reachable in two taps (or gives up after 5 hops). */
function reachable(route: string): boolean {
  let current = route;
  for (let hop = 0; hop < 5; hop += 1) {
    if (withinTwoTaps(current)) return true;
    const parent = ROUTE_ENTRY_POINTS[current];
    if (!parent) return false;
    current = parent;
  }
  return false;
}

const activeSlots = (route: string) =>
  NAV_SLOTS.filter((slot) => slot.match(route)).map((slot) => slot.href);

describe("bottom bar (016 ui-routes, amended 2026-12-10)", () => {
  it("has Aujourd'hui · Bibliothèque · (+) · Souvenirs · Pratiques with stable test ids", () => {
    expect(NAV_SLOTS.map((slot) => [slot.href, slot.labelKey, slot.testId])).toEqual([
      ["/", "nav.today", "nav-slot-today"],
      ["/library", "nav.library", "nav-slot-library"],
      ["/souvenirs", "memories.nav", "nav-slot-souvenirs"],
      ["/pratiques", "nav.practices", "nav-slot-pratiques"],
    ]);
  });

  it("activates the slots on the contract's routes", () => {
    const expected: Record<string, string[]> = {
      "/": ["/", "/settings"],
      "/library": ["/library", "/lists/books", "/music/tracks", "/items/abc", "/search"],
      "/souvenirs": [
        "/souvenirs",
        "/souvenirs/liste",
        "/progression/realisations",
        "/recap",
        "/books/insights",
        "/movies/insights",
        "/people",
        "/people/abc",
        "/places/abc",
      ],
      "/pratiques": [
        "/pratiques",
        "/more",
        "/fitness",
        "/fitness/settings",
        "/music-practice/dj-sets/abc",
        "/plants/potager",
      ],
    };
    for (const [slot, routes] of Object.entries(expected)) {
      for (const route of routes) expect(activeSlots(route), route).toEqual([slot]);
    }
  });

  it("keeps /music (library) apart from /music-practice (Pratiques)", () => {
    expect(matchesSection("/music/tracks", "/music")).toBe(true);
    expect(matchesSection("/music-practice/dj-sets", "/music")).toBe(false);
    expect(LIBRARY_NAV.match("/music-practice")).toBe(false);
    expect(PRACTICES_NAV.match("/music-practice")).toBe(true);
  });

  it("gives the statistics under /books and /movies to Souvenirs, not Bibliothèque", () => {
    expect(LIBRARY_NAV.match("/books/insights")).toBe(false);
    expect(MEMORIES_NAV.match("/books/insights")).toBe(true);
    expect(LIBRARY_NAV.match("/books")).toBe(true);
  });

  it("highlights exactly one slot on every page", () => {
    for (const route of KNOWN_ROUTES) expect(activeSlots(route), route).toHaveLength(1);
  });

  it("keeps Réglages under Aujourd'hui, where its gear lives", () => {
    expect(TODAY_NAV.match(SETTINGS_LINK.href)).toBe(true);
    expect(SETTINGS_LINK.match("/fitness/settings")).toBe(false);
    expect(TODAY_NAV.match("/search")).toBe(false);
  });
});

describe("route map", () => {
  it("reaches every top-level destination within two taps", () => {
    for (const route of TOP_LEVEL) expect(withinTwoTaps(route), route).toBe(true);
  });

  it("gives every page an entry point", () => {
    const missing = KNOWN_ROUTES.filter((route) => !reachable(route));
    expect(missing, "add these routes to ROUTE_ENTRY_POINTS").toEqual([]);
  });

  it("keeps /more as a way into Pratiques for old links", () => {
    expect(KNOWN_ROUTES).toContain("/more");
    expect(ROUTE_ENTRY_POINTS["/more"]).toBe("/pratiques");
  });

  it("keeps /recap as a way into the Fil de vie for old links (027)", () => {
    expect(KNOWN_ROUTES).toContain("/recap");
    expect(ROUTE_ENTRY_POINTS["/recap"]).toBe("/souvenirs");
    expect([...firstTap, ...secondTap]).not.toContain("/recap");
  });

  it("lists only existing routes", () => {
    const routes = new Set(KNOWN_ROUTES);
    const targets = [
      ...firstTap,
      ...secondTap,
      ...Object.keys(ROUTE_ENTRY_POINTS),
      ...Object.values(ROUTE_ENTRY_POINTS),
      ...PLANTS_TABS.map((tab) => tab.href),
    ];
    for (const href of targets) expect(routes.has(href), href).toBe(true);
  });
});

describe("hubs", () => {
  it("lists Sport · Musique · Plantes · Projets on Pratiques, each with its activity line", () => {
    expect(PRACTICE_ENTRIES.map((entry) => [entry.key, entry.href, entry.labelKey])).toEqual([
      ["fitness", "/fitness", "fitness.nav"],
      ["music-practice", "/music-practice", "practices.musicPractice"],
      ["plants", "/plants", "plants.nav"],
      ["projects", "/projects", "codeProjects.nav"],
    ]);
    for (const entry of PRACTICE_ENTRIES) {
      expect(typeof entry.activity.read, entry.key).toBe("function");
      expect(PRACTICES_NAV.match(entry.href), entry.key).toBe(true);
    }
  });

  it("gathers the statistics under Souvenirs (« Regarder en arrière »)", () => {
    expect(LOOK_BACK_ENTRIES.map((entry) => [entry.key, entry.href])).toEqual([
      ["books-insights", "/books/insights"],
      ["movies-insights", "/movies/insights"],
    ]);
    for (const entry of LOOK_BACK_ENTRIES) expect(MEMORIES_NAV.match(entry.href)).toBe(true);
  });

  it("puts the search at the top of Bibliothèque", () => {
    expect(LIBRARY_SEARCH.href).toBe("/search");
    expect(LIBRARY_NAV.match(LIBRARY_SEARCH.href)).toBe(true);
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
      "idea",
    ];
    expect(LIBRARY_ENTRIES.map((e) => e.itemType).sort()).toEqual([...types].sort());
    expect(LIBRARY_ENTRIES.map((e) => e.key)).toEqual([
      "books",
      "movies",
      "artists",
      "tracks",
      "recipes",
      "shopping",
      "ideas",
    ]);
    expect(libraryEntryForItemType("book").href).toBe("/lists/books");
    // 021: the idea page's back link « ← Idées ».
    expect(libraryEntryForItemType("idea")).toMatchObject({
      href: "/lists/ideas",
      labelKey: "list.ideas",
    });
    expect(libraryEntryForItemType("music_track").href).toBe("/music/tracks");
  });
});
