import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Clapperboard,
  CookingPot,
  Dumbbell,
  Feather,
  FolderCode,
  Guitar,
  Leaf,
  Lightbulb,
  Mic2,
  Music,
  ShoppingBasket,
} from "lucide-react";
import type { ItemType } from "@/domain/item";

/**
 * Domain identity (016 "Aube"). Each domain keeps one colour, used small (icon tint, tab,
 * cover spine), never as a large fill. Colours are CSS variables from globals.css so they
 * follow the light/dark theme; the dark values meet 3:1 on the dark surfaces.
 */
export type DomainId =
  | "book"
  | "movie"
  | "music"
  | "recipe"
  | "shopping"
  | "plants"
  | "fitness"
  | "musicPractice"
  | "souvenirs"
  | "code"
  | "idea"
  | "people";

/** CSS custom property (without var()) holding each domain colour. */
export const DOMAIN_COLOR_TOKEN: Record<DomainId, string> = {
  book: "--livre",
  movie: "--film",
  music: "--musique",
  recipe: "--recette",
  shopping: "--courses",
  plants: "--plante",
  fitness: "--sport",
  musicPractice: "--musique",
  souvenirs: "--souvenir",
  code: "--code",
  // 021: ideas share plume with the owner's own inner world (research R14).
  idea: "--plume",
  // 017: people and places wear plume too, the colour of the user's own world.
  people: "--plume",
};

export function domainColor(domain: DomainId): string {
  return `var(${DOMAIN_COLOR_TOKEN[domain]})`;
}

/** Translucent tint of a domain colour for icon chips and soft backgrounds. */
export function domainTint(domain: DomainId, percent = 14): string {
  return `color-mix(in srgb, ${domainColor(domain)} ${percent}%, transparent)`;
}

export type DomainVisual = {
  domain: DomainId;
  /** Domain colour (CSS value) for stripes, spines and icon tint. */
  accentColor: string;
  /** Soft tint of the domain colour for icon chips. */
  accentSoft: string;
  icon: LucideIcon;
};

function visual(domain: DomainId, icon: LucideIcon): DomainVisual {
  return { domain, accentColor: domainColor(domain), accentSoft: domainTint(domain), icon };
}

export type ListTypeVisual = DomainVisual;

export const LIST_TYPE_VISUAL: Record<ItemType, ListTypeVisual> = {
  shopping: visual("shopping", ShoppingBasket),
  book: visual("book", BookOpen),
  movie: visual("movie", Clapperboard),
  recipe: visual("recipe", CookingPot),
  // Design spec § 3.2 gives the music domain one icon; artists keep a microphone so the two
  // music lists stay distinguishable side by side.
  music_artist: visual("music", Mic2),
  music_track: visual("music", Music),
  idea: visual("idea", Lightbulb),
};

/** Domains that are not item lists (hubs reached from Pratiques and the bottom nav). */
export const FEATURE_VISUAL = {
  plants: visual("plants", Leaf),
  fitness: visual("fitness", Dumbbell),
  musicPractice: visual("musicPractice", Guitar),
  souvenirs: visual("souvenirs", Feather),
  code: visual("code", FolderCode),
} as const satisfies Record<string, DomainVisual>;
