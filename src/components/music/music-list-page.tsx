"use client";

import { ListScreen } from "@/components/lists/list-screen";

export type MusicListKind = "music_artist" | "music_track";

export type MusicListPageProps = {
  kind: MusicListKind;
};

/** `/music/artists` and `/music/tracks`: the same calm list as every other type. */
export function MusicListPage({ kind }: MusicListPageProps) {
  return <ListScreen key={kind} itemType={kind} />;
}
