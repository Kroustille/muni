import type { QuickAddChip } from "@/application/quick-add/quick-add-query";
import type { ItemType } from "@/domain/item";

/** When the user is on a typed list, quick-add can skip the type picker. */
export function itemTypeFromPath(pathname: string): ItemType | null {
  if (pathname === "/lists/shopping") return "shopping";
  if (pathname === "/lists/books") return "book";
  if (pathname === "/lists/movies") return "movie";
  if (pathname === "/lists/recipes") return "recipe";
  if (pathname === "/music/artists") return "music_artist";
  if (pathname === "/music/tracks") return "music_track";
  return null;
}

/** What `openQuickAdd` accepts: a chip, or an item type (music types map to « Musique »). */
export type QuickAddPreset = QuickAddChip | ItemType;

export function chipFromPreset(preset: QuickAddPreset): QuickAddChip {
  if (preset === "music_artist" || preset === "music_track") return "music";
  if (preset === "idea") return "all"; // TODO(021) T2120: the « Idée » chip
  return preset;
}

/**
 * Chip preset for the + slot and the sidebar « Ajouter » (FR-024): a typed list presets its
 * chip, the Souvenirs screens preset « Souvenir », everywhere else « Tout ».
 */
export function quickAddChipFromPath(pathname: string): QuickAddChip {
  const itemType = itemTypeFromPath(pathname);
  if (itemType !== null) return chipFromPreset(itemType);
  if (pathname === "/souvenirs" || pathname.startsWith("/souvenirs/")) return "souvenir";
  return "all";
}
