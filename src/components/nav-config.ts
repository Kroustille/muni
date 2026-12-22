import type { LucideIcon } from "lucide-react";
import {
  ChartColumn,
  Feather,
  LibraryBig,
  MapPin,
  Search,
  Settings,
  Sprout,
  Sunrise,
  Users,
} from "lucide-react";
import {
  readFitnessActivity,
  readMusicPracticeActivity,
  readPlantsActivity,
  type PracticeActivity,
} from "@/application/practices/practice-activity";
import { readCodeProjectsActivity } from "@/application/code-projects/activity-line";
import { FEATURE_VISUAL, type DomainId } from "@/components/list-type-visual";
import type { ClientContext } from "@/composition/client";
import type { ItemType } from "@/domain/item";
import type { MessageKey, PluralMessageBase } from "@/i18n";

/**
 * Navigation map (016 "Aube", specs/016-refonte-aube/contracts/ui-routes.md, amended 2026-12-10).
 * Mobile bottom bar: Aujourd'hui · Bibliothèque · (+) · Souvenirs · Pratiques. Each slot is a
 * page whose links reach everything else in one more tap: Réglages from Aujourd'hui's gear,
 * Recherche at the top of Bibliothèque, « Regarder en arrière » on Souvenirs, the daily
 * practices on Pratiques.
 */

/** Matches a route and everything below it (`/music` matches `/music/tracks`, not `/music-practice`). */
export function matchesSection(pathname: string, ...roots: string[]): boolean {
  return roots.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export type NavLink = {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  match: (pathname: string) => boolean;
};

export type NavDestination = NavLink & { testId: string };

const navLink = (link: Omit<NavLink, "match">): NavLink => ({
  ...link,
  match: (pathname) => matchesSection(pathname, link.href),
});

/** Réglages: the gear of Aujourd'hui (mobile) and the quiet link at the sidebar's foot. */
export const SETTINGS_LINK: NavLink = navLink({
  href: "/settings",
  labelKey: "nav.settings",
  icon: Settings,
});

/** Recherche: the field-like entry at the top of Bibliothèque (and of its sidebar section). */
export const LIBRARY_SEARCH: NavLink = navLink({
  href: "/search",
  labelKey: "nav.search",
  icon: Search,
});

/**
 * The statistics (under /books and /movies): « Regarder en arrière », in Souvenirs. `/recap` was a
 * page: it now leads to the Fil de vie (027), whose slot stays lit on the way.
 */
export const LOOK_BACK_ROUTES = ["/recap", "/books/insights", "/movies/insights"];

export const LIBRARY_SECTION_ROOTS = [
  "/library",
  "/lists",
  "/music",
  "/items",
  LIBRARY_SEARCH.href,
  "/books",
  "/movies",
];

/** « Ton carnet » (017): the people and places of the souvenirs, in Souvenirs. */
export const CARNET_ROUTES = ["/people", "/places"];

export const SOUVENIRS_SECTION_ROOTS = [
  "/souvenirs",
  "/progression",
  ...LOOK_BACK_ROUTES,
  ...CARNET_ROUTES,
];

/** `/more` was the Plus hub: it now redirects to /pratiques (old links, the installed PWA). */
export const PRACTICES_SECTION_ROOTS = [
  "/pratiques",
  "/more",
  "/fitness",
  "/music-practice",
  "/plants",
  "/projects",
];

/** Aujourd'hui also holds Réglages: its gear lives there, so the bar shows the way back. */
export const TODAY_NAV: NavDestination = {
  href: "/",
  labelKey: "nav.today",
  icon: Sunrise,
  testId: "nav-slot-today",
  match: (pathname) => pathname === "/" || SETTINGS_LINK.match(pathname),
};

export const LIBRARY_NAV: NavDestination = {
  href: "/library",
  labelKey: "nav.library",
  icon: LibraryBig,
  testId: "nav-slot-library",
  match: (pathname) =>
    !matchesSection(pathname, ...LOOK_BACK_ROUTES) &&
    matchesSection(pathname, ...LIBRARY_SECTION_ROOTS),
};

export const MEMORIES_NAV: NavDestination = {
  href: "/souvenirs",
  labelKey: "memories.nav",
  icon: Feather,
  testId: "nav-slot-souvenirs",
  match: (pathname) => matchesSection(pathname, ...SOUVENIRS_SECTION_ROOTS),
};

export const PRACTICES_NAV: NavDestination = {
  href: "/pratiques",
  labelKey: "nav.practices",
  icon: Sprout,
  testId: "nav-slot-pratiques",
  match: (pathname) => matchesSection(pathname, ...PRACTICES_SECTION_ROOTS),
};

/** The four route slots, in bar order; quick-add sits between Bibliothèque and Souvenirs. */
export const NAV_SLOTS: readonly NavDestination[] = [
  TODAY_NAV,
  LIBRARY_NAV,
  MEMORIES_NAV,
  PRACTICES_NAV,
];
export const BOTTOM_NAV_START: readonly NavDestination[] = NAV_SLOTS.slice(0, 2);
export const BOTTOM_NAV_END: readonly NavDestination[] = NAV_SLOTS.slice(2);

export type LibraryEntryKey =
  "books" | "movies" | "artists" | "tracks" | "recipes" | "shopping" | "ideas";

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
  // 021 Idées: last, after Courses.
  libraryEntry("ideas", "/lists/ideas", "list.ideas", "idea"),
];

export type HubLink = {
  /** Stable id for the hub's test ids (`practice-entry-{key}`, `look-back-{key}`). */
  key: string;
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** Domain colour for the icon tile; neutral (plume) when omitted. */
  domain?: DomainId;
  match: (pathname: string) => boolean;
};

/** A hub entry, active on its route and below. */
function hubLink<T extends HubLink>(link: Omit<T, "match">): T {
  return { ...link, match: (pathname: string) => matchesSection(pathname, link.href) } as T;
}

/** « Regarder en arrière » on Souvenirs: compact tiles, full labels in the sidebar. */
export type LookBackEntry = HubLink & { shortLabelKey: MessageKey; domain: DomainId };

export const LOOK_BACK_ENTRIES: readonly LookBackEntry[] = [
  hubLink<LookBackEntry>({
    key: "books-insights",
    href: "/books/insights",
    labelKey: "lookBack.booksInsights",
    shortLabelKey: "lookBack.booksInsights.short",
    icon: ChartColumn,
    domain: "book",
  }),
  hubLink<LookBackEntry>({
    key: "movies-insights",
    href: "/movies/insights",
    labelKey: "lookBack.moviesInsights",
    shortLabelKey: "lookBack.moviesInsights.short",
    icon: ChartColumn,
    domain: "movie",
  }),
];

/** « Ton carnet » on Souvenirs (017 ui-routes): Personnes and Lieux, next to « Regarder en arrière ». */
export const CARNET_ENTRIES: readonly HubLink[] = [
  hubLink<HubLink>({ key: "people", href: "/people", labelKey: "people.title", icon: Users }),
  hubLink<HubLink>({ key: "places", href: "/places", labelKey: "places.title", icon: MapPin }),
];

/**
 * The last-activity line of a Pratiques row: `read` gets the facts from the device store
 * (offline), the keys say them in French. Facts without a key fall back to the static hint.
 */
export type PracticeActivitySource = {
  /** `today` is the local calendar day ("YYYY-MM-DD"). */
  read: (context: ClientContext, today: string) => Promise<PracticeActivity>;
  /** `last`: « Dernière séance {when} » ({when}: « hier », « il y a 3 jours », « le 3 déc. »). */
  lastKey: MessageKey;
  /** `last` on today, when it reads better as its own sentence (« Avancé aujourd'hui »). */
  todayKey?: MessageKey;
  /** `ongoing`: the line, and where the row leads instead of the hub. */
  ongoing?: { key: MessageKey; href: (id: string) => string };
  /** `count`: « 3 plantes ». */
  countKey?: PluralMessageBase;
};

export type PracticeEntry = HubLink & {
  /** Shown while there is no activity to tell (and before the first workout, plant…). */
  hintKey: MessageKey;
  activity: PracticeActivitySource;
};

/**
 * Pratiques: the daily practices, one tap each. Adding one (020 « Projets ») is one entry here:
 * route, label, icon, hint and its activity line.
 */
export const PRACTICE_ENTRIES: readonly PracticeEntry[] = [
  hubLink<PracticeEntry>({
    key: "fitness",
    href: "/fitness",
    labelKey: "fitness.nav",
    hintKey: "practices.fitness.hint",
    icon: FEATURE_VISUAL.fitness.icon,
    domain: "fitness",
    activity: {
      read: (context, today) => readFitnessActivity(context.fitnessWorkoutUseCases, today),
      lastKey: "practices.fitness.last",
      ongoing: { key: "practices.fitness.ongoing", href: (id) => `/fitness/workout/${id}` },
    },
  }),
  hubLink<PracticeEntry>({
    key: "music-practice",
    href: "/music-practice",
    labelKey: "practices.musicPractice",
    hintKey: "practices.musicPractice.hint",
    icon: FEATURE_VISUAL.musicPractice.icon,
    domain: "musicPractice",
    activity: {
      read: (context, today) =>
        readMusicPracticeActivity(
          {
            logs: context.practiceLogUseCases,
            compositions: context.musicCompositionUseCases,
            sessions: context.compositionSessionUseCases,
          },
          today,
        ),
      lastKey: "practices.musicPractice.last",
      ongoing: {
        key: "practices.musicPractice.ongoing",
        href: (id) => `/music-practice/compositions/${id}`,
      },
    },
  }),
  hubLink<PracticeEntry>({
    key: "plants",
    href: "/plants",
    labelKey: "plants.nav",
    hintKey: "practices.plants.hint",
    icon: FEATURE_VISUAL.plants.icon,
    domain: "plants",
    activity: {
      read: (context, today) =>
        readPlantsActivity(
          { plants: context.plantUseCases, care: context.recordCareEventUseCases },
          today,
        ),
      lastKey: "practices.plants.last",
      countKey: "practices.plants.count",
    },
  }),
  // 020 Projets de code: « Avancé aujourd'hui » · « Dernière avancée : … » · « Pas encore
  // d'avancée » · « Note tes projets de code » (the hint, while there is no project).
  hubLink<PracticeEntry>({
    key: "projects",
    href: "/projects",
    labelKey: "codeProjects.nav",
    hintKey: "codeProjects.activity.empty",
    icon: FEATURE_VISUAL.code.icon,
    domain: "code",
    activity: {
      read: (context, today) =>
        readCodeProjectsActivity(
          {
            projects: context.codeProjectUseCases,
            progress: context.codeProgressUseCases,
            ideas: { listIdeas: () => context.itemUseCases.listItems("idea") },
          },
          today,
        ),
      lastKey: "codeProjects.activity.last",
      todayKey: "codeProjects.activity.today",
      countKey: "codeProjects.activity.noneYet",
    },
  }),
];

/**
 * Secondary routes and the page that links to them (contract § Secondary routes). With the
 * slots, the hub entries, Réglages and Recherche this is the full entry-point map; the route-map
 * unit test fails when a page.tsx has no entry here.
 */
export const ROUTE_ENTRY_POINTS: Readonly<Record<string, string>> = {
  "/books": "/lists/books",
  "/movies": "/lists/movies",
  "/more": "/pratiques",
  "/recap": "/souvenirs",
  "/souvenirs/liste": "/souvenirs",
  "/progression": "/souvenirs",
  "/progression/objectifs/nouveau": "/progression",
  "/progression/realisations": "/souvenirs",
  "/plants/potager": "/plants",
  // 028 T2822: the typing trial, by its address only; it goes with T2832.
  "/settings/essai-saisie": "/settings",
  "/fitness/sessions": "/fitness",
  "/fitness/history": "/fitness",
  "/fitness/exercises": "/fitness",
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
