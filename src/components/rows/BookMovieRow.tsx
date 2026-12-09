"use client";

import { CoverRow, type ItemRowProps } from "@/components/rows/cover-row";
import type { Item } from "@/domain/item";

export type BookMovieRowProps = ItemRowProps<Item & { type: "book" | "movie" }>;

/** Livre or film/série: cover, « auteur · p. 212 » or « réalisateur · année », one indicator. */
export function BookMovieRow(props: BookMovieRowProps) {
  return <CoverRow {...props} domain={props.item.type} />;
}
