import type { QuickAddChip } from "@/application/quick-add/quick-add-query";
import type { ItemType } from "@/domain/item";

/** When the user is on a typed list, quick-add can skip the type picker. */
export function itemTypeFromPath(pathname: string): ItemType | null {
  if (pathname === "/lists/shopping") return "shopping";
  if (pathname === "/lists/books") return "book";
  if (pathname === "/lists/movies") return "movie";
  if (pathname === "/lists/recipes") return "recipe";
  if (pathname === "/lists/ideas") return "idea";
  if (pathname === "/music/artists") return "music_artist";
  if (pathname === "/music/tracks") return "music_track";
  return null;
}

/**
 * 024 FR-003: on a project page (`/projects/{id}`), the « Idée » chip's « Projet » is preset to
 * that project.
 */
export function projectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  return match === null ? null : decodeURIComponent(match[1]!);
}

/** What `openQuickAdd` accepts: a chip, or an item type (music types map to « Musique »). */
export type QuickAddPreset = QuickAddChip | ItemType;

export function chipFromPreset(preset: QuickAddPreset): QuickAddChip {
  if (preset === "music_artist" || preset === "music_track") return "music";
  return preset;
}

/** Routes of the Souvenirs slot, where the + presets « Souvenir ». */
const SOUVENIR_SECTIONS = ["/souvenirs", "/progression"] as const;

/**
 * Chip preset for the + slot and the sidebar « Ajouter » (FR-024): a typed list presets its
 * chip, the Souvenirs slot's screens (`/souvenirs*` and, owner 2026-12-13, `/progression*`)
 * preset « Souvenir », everywhere else « Tout ».
 */
export function quickAddChipFromPath(pathname: string): QuickAddChip {
  const itemType = itemTypeFromPath(pathname);
  if (itemType !== null) return chipFromPreset(itemType);
  if (SOUVENIR_SECTIONS.some((root) => pathname === root || pathname.startsWith(`${root}/`))) {
    return "souvenir";
  }
  return "all";
}
