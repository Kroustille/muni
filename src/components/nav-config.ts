import type { LucideIcon } from "lucide-react";
import {
  CalendarRange,
  ChartColumn,
  Ellipsis,
  Feather,
  LibraryBig,
  Search,
  Settings,
  Sunrise,
} from "lucide-react";
import { FEATURE_VISUAL, type DomainId } from "@/components/list-type-visual";
import type { ItemType } from "@/domain/item";
import type { MessageKey } from "@/i18n";

/**
 * Navigation map (016 "Aube", specs/016-refonte-aube/contracts/ui-routes.md). Mobile bottom bar:
 * Aujourd'hui · Bibliothèque · (+) · Souvenirs · Plus. Bibliothèque and Plus are hub pages, so
 * every top-level destination is at most two taps away.
 */

/** Matches a route and everything below it (`/music` matches `/music/tracks`, not `/music-practice`). */
export function matchesSection(pathname: string, ...roots: string[]): boolean {
  return roots.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export type NavDestination = {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  testId: string;
  match: (pathname: string) => boolean;
};

/** Statistics live under /books and /movies but belong to Plus ("Regarder en arrière"). */
export const INSIGHTS_ROUTES = ["/books/insights", "/movies/insights"];

export const LIBRARY_SECTION_ROOTS = [
  "/library",
  "/lists",
  "/music",
  "/items",
  "/search",
  "/books",
  "/movies",
];

export const SOUVENIRS_SECTION_ROOTS = ["/souvenirs", "/progression"];

export const MORE_SECTION_ROOTS = [
  "/more",
  "/plants",
  "/fitness",
  "/music-practice",
  "/recap",
  "/settings",
  ...INSIGHTS_ROUTES,
];

export const TODAY_NAV: NavDestination = {
  href: "/",
  labelKey: "nav.today",
  icon: Sunrise,
  testId: "nav-slot-today",
  match: (pathname) => pathname === "/",
};

export const LIBRARY_NAV: NavDestination = {
  href: "/library",
  labelKey: "nav.library",
  icon: LibraryBig,
  testId: "nav-slot-library",
  match: (pathname) =>
    !matchesSection(pathname, ...INSIGHTS_ROUTES) &&
    matchesSection(pathname, ...LIBRARY_SECTION_ROOTS),
};

export const MEMORIES_NAV: NavDestination = {
  href: "/souvenirs",
  labelKey: "memories.nav",
  icon: Feather,
  testId: "nav-slot-souvenirs",
  match: (pathname) => matchesSection(pathname, ...SOUVENIRS_SECTION_ROOTS),
};

export const MORE_NAV: NavDestination = {
  href: "/more",
  labelKey: "nav.more",
  icon: Ellipsis,
  testId: "nav-slot-more",
  match: (pathname) => matchesSection(pathname, ...MORE_SECTION_ROOTS),
};

/** The four route slots, in bar order; quick-add sits between Bibliothèque and Souvenirs. */
export const NAV_SLOTS: readonly NavDestination[] = [
  TODAY_NAV,
  LIBRARY_NAV,
  MEMORIES_NAV,
  MORE_NAV,
];
export const BOTTOM_NAV_START: readonly NavDestination[] = NAV_SLOTS.slice(0, 2);
export const BOTTOM_NAV_END: readonly NavDestination[] = NAV_SLOTS.slice(2);

export type LibraryEntryKey = "books" | "movies" | "artists" | "tracks" | "recipes" | "shopping";

export type LibraryEntry = {
  key: LibraryEntryKey;
  href: string;
  labelKey: MessageKey;
  itemType: ItemType;
  /** Entries sharing a group are listed under its heading (« Musique »). */
  groupKey?: MessageKey;
  match: (pathname: string) => boolean;
};

const libraryEntry = (
  key: LibraryEntryKey,
  href: string,
  labelKey: MessageKey,
  itemType: ItemType,
  groupKey?: MessageKey,
): LibraryEntry => ({
  key,
  href,
  labelKey,
  itemType,
  groupKey,
  match: (pathname) => matchesSection(pathname, href),
});

/** Bibliothèque: the typed lists. */
export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  libraryEntry("books", "/lists/books", "list.books", "book"),
  libraryEntry("movies", "/lists/movies", "library.movies", "movie"),
  libraryEntry("artists", "/music/artists", "list.musicArtists", "music_artist", "library.music"),
  libraryEntry("tracks", "/music/tracks", "list.musicTracks", "music_track", "library.music"),
  libraryEntry("recipes", "/lists/recipes", "list.recipes", "recipe"),
  libraryEntry("shopping", "/lists/shopping", "list.shopping", "shopping"),
];

export type HubLink = {
  /** Stable id for `more-entry-{key}` test ids. */
  key: string;
  href: string;
  labelKey: MessageKey;
  hintKey: MessageKey;
  icon: LucideIcon;
  /** Domain colour for the icon tile; neutral (plume) when omitted. */
  domain?: DomainId;
  match: (pathname: string) => boolean;
};

const hubLink = (link: Omit<HubLink, "match">): HubLink => ({
  ...link,
  match: (pathname) => matchesSection(pathname, link.href),
});

export type HubGroup = { labelKey: MessageKey; entries: readonly HubLink[] };

/** Plus: everything that is not a list or a memory (contract § Plus). */
export const MORE_GROUPS: readonly HubGroup[] = [
  {
    labelKey: "more.group.daily",
    entries: [
      hubLink({
        key: "plants",
        href: "/plants",
        labelKey: "plants.nav",
        hintKey: "more.plants.hint",
        icon: FEATURE_VISUAL.plants.icon,
        domain: "plants",
      }),
      hubLink({
        key: "fitness",
        href: "/fitness",
        labelKey: "fitness.nav",
        hintKey: "more.fitness.hint",
        icon: FEATURE_VISUAL.fitness.icon,
        domain: "fitness",
      }),
      hubLink({
        key: "music-practice",
        href: "/music-practice",
        labelKey: "musicPractice.nav",
        hintKey: "more.musicPractice.hint",
        icon: FEATURE_VISUAL.musicPractice.icon,
        domain: "musicPractice",
      }),
    ],
  },
  {
    labelKey: "more.group.lookBack",
    entries: [
      hubLink({
        key: "recap",
        href: "/recap",
        labelKey: "recap.nav",
        hintKey: "more.recap.hint",
        icon: CalendarRange,
      }),
      hubLink({
        key: "books-insights",
        href: "/books/insights",
        labelKey: "more.booksInsights",
        hintKey: "more.booksInsights.hint",
        icon: ChartColumn,
        domain: "book",
      }),
      hubLink({
        key: "movies-insights",
        href: "/movies/insights",
        labelKey: "more.moviesInsights",
        hintKey: "more.moviesInsights.hint",
        icon: ChartColumn,
        domain: "movie",
      }),
    ],
  },
  {
    labelKey: "more.group.muni",
    entries: [
      hubLink({
        key: "search",
        href: "/search",
        labelKey: "nav.search",
        hintKey: "more.search.hint",
        icon: Search,
      }),
      hubLink({
        key: "settings",
        href: "/settings",
        labelKey: "nav.settings",
        hintKey: "more.settings.hint",
        icon: Settings,
      }),
    ],
  },
];

/** Plus entries flattened, as the desktop sidebar lists them. */
export const MORE_ENTRIES: readonly HubLink[] = MORE_GROUPS.flatMap((group) => group.entries);

/**
 * Secondary routes and the page that links to them (contract § Secondary routes). With the
 * slots, LIBRARY_ENTRIES and MORE_ENTRIES this is the full entry-point map; the route-map unit
 * test fails when a page.tsx has no entry here.
 */
export const ROUTE_ENTRY_POINTS: Readonly<Record<string, string>> = {
  "/books": "/lists/books",
  "/movies": "/lists/movies",
  "/souvenirs/liste": "/souvenirs",
  "/progression": "/souvenirs",
  "/progression/objectifs/nouveau": "/progression",
  "/progression/realisations": "/souvenirs",
  "/plants/potager": "/plants",
  "/fitness/sessions": "/fitness",
  "/fitness/history": "/fitness",
  "/fitness/settings": "/fitness",
  "/music-practice/compositions": "/music-practice",
  "/music-practice/dj-sets": "/music-practice",
  "/music-practice/apprentissage": "/music-practice",
  "/music-practice/apprentissage/plan": "/music-practice/apprentissage",
  "/music-practice/apprentissage/today": "/music-practice/apprentissage",
};

/** Typed list that owns an item, for the detail page back link. */
export function libraryEntryForItemType(itemType: ItemType): LibraryEntry {
  return LIBRARY_ENTRIES.find((entry) => entry.itemType === itemType)!;
}
