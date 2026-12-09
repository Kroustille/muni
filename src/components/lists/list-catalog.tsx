"use client";

import { BookTitleCatalogFlow } from "@/components/books/book-title-catalog-flow";
import { MovieCatalogFlow } from "@/components/movies/movie-catalog-flow";
import { MusicArtistCatalogFlow } from "@/components/music/artist-catalog-flow";
import { MusicTrackCatalogFlow } from "@/components/music/track-catalog-flow";
import type { ItemType } from "@/domain/item";

const TYPES_WITH_CATALOG: ReadonlySet<ItemType> = new Set([
  "book",
  "movie",
  "music_artist",
  "music_track",
]);

export function hasListCatalog(type: ItemType): boolean {
  return TYPES_WITH_CATALOG.has(type);
}

export type ListCatalogProps = {
  itemType: ItemType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

/**
 * Catalog search of a list, opened from the header « ⋯ » menu (the row of buttons above the
 * list is gone). The unified quick-add sheet (016 US3) offers the same catalogs from « + ».
 */
export function ListCatalog({ itemType, open, onOpenChange, onSaved }: ListCatalogProps) {
  const flow = { open, onOpenChange, onSaved };
  switch (itemType) {
    case "book":
      return <BookTitleCatalogFlow {...flow} />;
    case "movie":
      return <MovieCatalogFlow {...flow} />;
    case "music_artist":
      return <MusicArtistCatalogFlow {...flow} />;
    case "music_track":
      return <MusicTrackCatalogFlow {...flow} />;
    default:
      return null;
  }
}
