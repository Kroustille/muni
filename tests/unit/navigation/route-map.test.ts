import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

import { PLANTS_TABS, SOUVENIRS_TABS } from "@/components/hub-tabs-config";
import {
  LIBRARY_ENTRIES,
  LIBRARY_NAV,
  MEMORIES_NAV,
  MORE_ENTRIES,
  MORE_GROUPS,
  MORE_NAV,
  NAV_SLOTS,
  ROUTE_ENTRY_POINTS,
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
const KNOWN_ROUTES = [...staticRoutes(), ...LIST_PAGES];

/** Top-level destinations of the contract (017's Personnes and Lieux come later). */
const TOP_LEVEL = [
  "/",
  "/library",
  "/lists/books",
  "/lists/movies",
  "/music/artists",
  "/music/tracks",
  "/lists/recipes",
  "/lists/shopping",
  "/search",
  "/souvenirs",
  "/souvenirs/liste",
  "/progression",
  "/progression/realisations",
  "/more",
  "/plants",
  "/fitness",
  "/music-practice",
  "/recap",
  "/books/insights",
  "/movies/insights",
  "/settings",
];

const firstTap = new Set(NAV_SLOTS.map((slot) => slot.href));
/** What the slot pages link to: hub rows, the library search entry, the Souvenirs tabs. */
const secondTap = new Set([
  ...LIBRARY_ENTRIES.map((entry) => entry.href),
  "/search",
  ...MORE_ENTRIES.map((entry) => entry.href),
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

describe("bottom bar (016 ui-routes)", () => {
  it("has Aujourd'hui · Bibliothèque · (+) · Souvenirs · Plus with stable test ids", () => {
    expect(NAV_SLOTS.map((slot) => [slot.href, slot.labelKey, slot.testId])).toEqual([
      ["/", "nav.today", "nav-slot-today"],
      ["/library", "nav.library", "nav-slot-library"],
      ["/souvenirs", "memories.nav", "nav-slot-souvenirs"],
      ["/more", "nav.more", "nav-slot-more"],
    ]);
  });

  it("activates the slots on the contract's routes", () => {
    for (const route of ["/library", "/lists/books", "/music/tracks", "/items/abc", "/search"]) {
      expect(LIBRARY_NAV.match(route), route).toBe(true);
    }
    for (const route of ["/souvenirs", "/souvenirs/liste", "/progression/realisations"]) {
      expect(MEMORIES_NAV.match(route), route).toBe(true);
    }
    for (const route of [
      "/more",
      "/plants/potager",
      "/fitness/settings",
      "/music-practice/dj-sets/abc",
      "/recap",
      "/books/insights",
      "/movies/insights",
      "/settings",
    ]) {
      expect(MORE_NAV.match(route), route).toBe(true);
    }
    expect(LIBRARY_NAV.match("/books/insights")).toBe(false);
    expect(TODAY_NAV.match("/search")).toBe(false);
  });

  it("keeps /music (library) apart from /music-practice (Plus)", () => {
    expect(matchesSection("/music/tracks", "/music")).toBe(true);
    expect(matchesSection("/music-practice/dj-sets", "/music")).toBe(false);
  });

  it("highlights exactly one slot on every page", () => {
    for (const route of KNOWN_ROUTES) {
      const active = NAV_SLOTS.filter((slot) => slot.match(route)).map((slot) => slot.href);
      expect(active, route).toHaveLength(1);
    }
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

  it("groups Plus as the contract does", () => {
    expect(MORE_GROUPS.map((group) => group.entries.map((entry) => entry.key))).toEqual([
      ["plants", "fitness", "music-practice"],
      ["recap", "books-insights", "movies-insights"],
      ["search", "settings"],
    ]);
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
    expect(LIBRARY_ENTRIES.map((e) => e.key)).toEqual([
      "books",
      "movies",
      "artists",
      "tracks",
      "recipes",
      "shopping",
    ]);
    expect(libraryEntryForItemType("book").href).toBe("/lists/books");
    expect(libraryEntryForItemType("music_track").href).toBe("/music/tracks");
  });
});
