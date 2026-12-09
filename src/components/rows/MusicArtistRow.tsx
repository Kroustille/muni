"use client";

import { CoverRow, type ItemRowProps } from "@/components/rows/cover-row";
import type { Item } from "@/domain/item";

export type MusicArtistRowProps = ItemRowProps<Item & { type: "music_artist" }>;

/** Artiste: placeholder in the music colour, who recommended them, stars once rated. */
export function MusicArtistRow(props: MusicArtistRowProps) {
  return <CoverRow {...props} domain="music" />;
}
