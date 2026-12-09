import type { TabMatch } from "@/components/ui/segmented-tabs-logic";
import type { MessageKey } from "@/i18n";

/** Sub-navigation of the hub pages, drawn with <SegmentedTabs>. */
export type HubTab = { href: string; labelKey: MessageKey; testId: string; match?: TabMatch };

/** The Souvenirs slot: one tab bar across the four 015 screens (contract § Souvenirs slot). */
export const SOUVENIRS_TABS: readonly HubTab[] = [
  { href: "/souvenirs", labelKey: "memories.tab.timeline", testId: "memories-tab-timeline" },
  { href: "/souvenirs/liste", labelKey: "memories.tab.list", testId: "memories-tab-list" },
  { href: "/progression", labelKey: "progression.tab.goals", testId: "progression-tab-goals" },
  {
    href: "/progression/realisations",
    labelKey: "progression.tab.achievements",
    testId: "progression-tab-achievements",
  },
];

export const MUSIC_PRACTICE_TABS: readonly HubTab[] = [
  {
    href: "/music-practice/compositions",
    labelKey: "musicPractice.tabs.compositions",
    testId: "music-practice-tab-compositions",
    match: "prefix",
  },
  {
    href: "/music-practice/dj-sets",
    labelKey: "musicPractice.tabs.djSets",
    testId: "music-practice-tab-dj-sets",
    match: "prefix",
  },
  {
    href: "/music-practice/apprentissage",
    labelKey: "musicPractice.tabs.apprentissage",
    testId: "music-practice-tab-apprentissage",
    match: "prefix",
  },
];

/** Plantes hub: plants and the vegetable garden (replaces the « Voir le potager » link). */
export const PLANTS_TABS: readonly HubTab[] = [
  { href: "/plants", labelKey: "plants.nav", testId: "plants-tab-plants" },
  {
    href: "/plants/potager",
    labelKey: "plants.potager.nav",
    testId: "plants-tab-potager",
    match: "prefix",
  },
];
