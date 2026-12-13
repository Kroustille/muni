import type { LibraryOverview } from "@/application/library/library-overview";
import type { LibraryEntryKey } from "@/components/nav-config";
import type { ItemType } from "@/domain/item";
import { t, tPlural } from "@/i18n";

const ENTRY_ITEM_TYPE: Record<LibraryEntryKey, ItemType> = {
  books: "book",
  movies: "movie",
  artists: "music_artist",
  tracks: "music_track",
  recipes: "recipe",
  shopping: "shopping",
  ideas: "idea",
};

/**
 * Status line under a Bibliothèque entry (016 ui-routes): « 27 livres · 2 en cours »,
 * « 14 · 1 série en cours », « 4 à écouter », « 5 à acheter », else the plain total;
 * « Liste vide » for an empty list, blank until the device store answers.
 */
export function libraryStatusLine(key: LibraryEntryKey, overview: LibraryOverview | null): string {
  if (overview === null) return "";
  const { total, highlight } = overview[ENTRY_ITEM_TYPE[key]];
  if (total === 0) return t("library.empty");
  const totalLine = tPlural(`library.count.${key}`, total);

  switch (key) {
    case "books":
      return highlight === 0
        ? totalLine
        : t("library.status.combined", {
            total: totalLine,
            detail: t("library.status.reading", { count: highlight }),
          });
    case "movies":
      return highlight === 0
        ? totalLine
        : t("library.status.combined", {
            total,
            detail: tPlural("library.status.seriesInProgress", highlight),
          });
    case "tracks":
      return highlight === 0 ? totalLine : t("library.status.toListen", { count: highlight });
    case "shopping":
      return highlight === 0
        ? t("library.status.allInCart")
        : t("library.status.toBuy", { count: highlight });
    default:
      return totalLine;
  }
}
