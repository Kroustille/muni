"use client";

import { CoverRow, type ItemRowProps } from "@/components/rows/cover-row";
import type { Item } from "@/domain/item";

export type GenericRowProps = ItemRowProps<Item & { type: "recipe" | "music_track" }>;

/** Recette (ingredient count or first line of notes) and morceau (artist, stars once heard). */
export function GenericRow(props: GenericRowProps) {
  return <CoverRow {...props} domain={props.item.type === "recipe" ? "recipe" : "music"} />;
}
