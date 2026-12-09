import { coverPathFor } from "@/application/covers/cover-path";
import type { CatalogHit } from "@/application/quick-add/quick-add-query";
import type { Item } from "@/domain/item";

/**
 * Same-origin cover / poster path for a quick-add catalog hit (016 US5): the hit's
 * `coverKey` wins, else its ISBN / work id / IMDb id. Null for music (no cover lookup):
 * the row keeps the typographic placeholder and no request is made.
 */
export function catalogHitCoverSrc(entry: CatalogHit): string | null {
  switch (entry.kind) {
    case "book":
      return coverPathFor({ ...entry.hit, type: "book" });
    case "movie":
      return coverPathFor({ ...entry.hit, type: "movie" });
    case "music_artist":
    case "music_track":
      return null;
  }
}

/** Cover for a « Déjà chez toi » item row (books and films; null for other types). */
export function itemCoverSrc(item: Item): string | null {
  return coverPathFor(item);
}
