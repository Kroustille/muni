import type { LucideIcon } from "lucide-react";
import {
  CalendarRange,
  ChartColumn,
  Ellipsis,
  LibraryBig,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import { FEATURE_VISUAL, type DomainId } from "@/components/list-type-visual";
import type { ItemType } from "@/domain/item";
import type { MessageKey } from "@/i18n";

/**
 * Navigation map (016 "Aube"). Mobile bottom nav: Aujourd'hui · Bibliothèque · (+) · Souvenirs ·
 * Plus. Bibliothèque and Plus are hub pages, so every section is at most two taps away.
 */

/** Matches a route and everything below it (`/music` matches `/music/tracks`, not `/music-practice`). */
export function matchesSection(pathname: string, ...roots: string[]): boolean {
  return roots.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export type NavDestination = {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
};

export const LIBRARY_SECTION_ROOTS = [
  "/bibliotheque",
  "/lists",
  "/music",
  "/books",
  "/movies",
  "/items",
];

export const MORE_SECTION_ROOTS = [
  "/plus",
  "/plants",
  "/fitness",
  "/music-practice",
  "/recap",
  "/progression",
  "/search",
  "/settings",
];

export const TODAY_NAV: NavDestination = {
  href: "/",
  labelKey: "nav.today",
  icon: Sun,
  match: (pathname) => pathname === "/",
};

/** Desktop sidebar keeps search at the top (mobile reaches it from Aujourd'hui and Plus). */
export const SEARCH_NAV: NavDestination = {
  href: "/search",
  labelKey: "nav.search",
  icon: Search,
  match: (pathname) => matchesSection(pathname, "/search"),
};

export const LIBRARY_NAV: NavDestination = {
  href: "/bibliotheque",
  labelKey: "nav.library",
  icon: LibraryBig,
  match: (pathname) => matchesSection(pathname, ...LIBRARY_SECTION_ROOTS),
};

export const MEMORIES_NAV: NavDestination = {
  href: "/souvenirs",
  labelKey: "memories.nav",
  icon: Sparkles,
  match: (pathname) => matchesSection(pathname, "/souvenirs"),
};

export const MORE_NAV: NavDestination = {
  href: "/plus",
  labelKey: "nav.more",
  icon: Ellipsis,
  match: (pathname) => matchesSection(pathname, ...MORE_SECTION_ROOTS),
};

/** Bottom nav slots around the central quick-add button. */
export const BOTTOM_NAV_START: readonly NavDestination[] = [TODAY_NAV, LIBRARY_NAV];
export const BOTTOM_NAV_END: readonly NavDestination[] = [MEMORIES_NAV, MORE_NAV];

export type LibraryEntry = {
  href: string;
  labelKey: MessageKey;
  itemType: ItemType;
  match: (pathname: string) => boolean;
};

const libraryEntry = (href: string, labelKey: MessageKey, itemType: ItemType): LibraryEntry => ({
  href,
  labelKey,
  itemType,
  match: (pathname) => matchesSection(pathname, href),
});

/** Bibliothèque: the typed lists. */
export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  libraryEntry("/lists/books", "list.books", "book"),
  libraryEntry("/lists/movies", "library.movies", "movie"),
  libraryEntry("/music/artists", "list.musicArtists", "music_artist"),
  libraryEntry("/music/tracks", "list.musicTracks", "music_track"),
  libraryEntry("/lists/recipes", "list.recipes", "recipe"),
  libraryEntry("/lists/shopping", "list.shopping", "shopping"),
];

export type HubLink = {
  href: string;
  labelKey: MessageKey;
  hintKey: MessageKey;
  icon: LucideIcon;
  /** Domain colour for the icon chip; neutral (plume) when omitted. */
  domain?: DomainId;
  match: (pathname: string) => boolean;
};

/** Hub link; `exact` keeps a sub-page (e.g. /fitness/settings) from matching its parent. */
const hubLink = (link: Omit<HubLink, "match">, exact = false): HubLink => ({
  ...link,
  match: (pathname) => (exact ? pathname === link.href : matchesSection(pathname, link.href)),
});

/** Bibliothèque: reading and watching statistics. */
export const LIBRARY_INSIGHTS: readonly HubLink[] = [
  hubLink({
    href: "/books/insights",
    labelKey: "library.insights.books",
    hintKey: "library.insights.books.hint",
    icon: ChartColumn,
    domain: "book",
  }),
  hubLink({
    href: "/movies/insights",
    labelKey: "library.insights.movies",
    hintKey: "library.insights.movies.hint",
    icon: ChartColumn,
    domain: "movie",
  }),
];

export type HubGroup = { labelKey: MessageKey; entries: readonly HubLink[] };

/** Plus: everything that is not a list or a memory, in three groups. */
export const MORE_GROUPS: readonly HubGroup[] = [
  {
    labelKey: "more.group.activities",
    entries: [
      hubLink({
        href: "/plants",
        labelKey: "plants.nav",
        hintKey: "more.plants.hint",
        icon: FEATURE_VISUAL.plants.icon,
        domain: "plants",
      }),
      hubLink({
        href: "/fitness",
        labelKey: "fitness.nav",
        hintKey: "more.fitness.hint",
        icon: FEATURE_VISUAL.fitness.icon,
        domain: "fitness",
      }),
      hubLink(
        {
          href: "/fitness/settings",
          labelKey: "more.fitnessSettings",
          hintKey: "more.fitnessSettings.hint",
          icon: SlidersHorizontal,
          domain: "fitness",
        },
        true,
      ),
      hubLink({
        href: "/music-practice",
        labelKey: "musicPractice.nav",
        hintKey: "more.musicPractice.hint",
        icon: FEATURE_VISUAL.musicPractice.icon,
        domain: "musicPractice",
      }),
    ],
  },
  {
    labelKey: "more.group.review",
    entries: [
      hubLink({
        href: "/recap",
        labelKey: "recap.nav",
        hintKey: "more.recap.hint",
        icon: CalendarRange,
      }),
      hubLink({
        href: "/progression",
        labelKey: "progression.nav",
        hintKey: "more.progression.hint",
        icon: Target,
      }),
    ],
  },
  {
    labelKey: "more.group.app",
    entries: [
      hubLink({
        href: "/search",
        labelKey: "nav.search",
        hintKey: "more.search.hint",
        icon: Search,
      }),
      hubLink({
        href: "/settings",
        labelKey: "nav.settings",
        hintKey: "more.settings.hint",
        icon: Settings,
      }),
    ],
  },
];

export const MORE_ENTRIES: readonly HubLink[] = MORE_GROUPS.flatMap((group) => group.entries);

/**
 * The desktop sidebar lists Plus entries except sub-settings (reachable from /plus) and search
 * (pinned at the top as {@link SEARCH_NAV}).
 */
export const SIDEBAR_MORE_ENTRIES: readonly HubLink[] = MORE_ENTRIES.filter(
  (entry) => entry.href !== "/fitness/settings" && entry.href !== SEARCH_NAV.href,
);

/** Typed list that owns an item, for the detail page back link. */
export function libraryEntryForItemType(itemType: ItemType): LibraryEntry {
  return LIBRARY_ENTRIES.find((entry) => entry.itemType === itemType)!;
}
