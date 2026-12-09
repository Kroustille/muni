import type { CatalogHit } from "@/application/quick-add/quick-add-query";
import type { Item } from "@/domain/item";

/**
 * Cover / poster URL for a quick-add catalog hit. Undefined keeps the typographic placeholder
 * until the same-origin covers (016 US5, `/api/covers/*`) are wired: return the cover path for
 * `hit` here and every result row picks it up.
 */
export function catalogHitCoverSrc(hit: CatalogHit): string | undefined {
  void hit;
  return undefined;
}

/** Cover for a « Déjà chez toi » item row; same wiring point as `catalogHitCoverSrc`. */
export function itemCoverSrc(item: Item): string | undefined {
  void item;
  return undefined;
}
