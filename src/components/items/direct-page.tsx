"use client";

import type { ReactNode } from "react";

import type { Item } from "@/domain/item";

import { IdeaPage } from "./idea-detail";
import { MusicReadView } from "./music-read-view";
import { ShoppingReadView } from "./shopping-read-view";
import { RecipeReadView } from "./recipe-read-view";
import { useTagSuggestions } from "./use-item";
import { WorkReadView } from "./work-read-view";

export type DirectPageProps = {
  item: Item;
  /** 1 on the page, 2 in the split panel. */
  headingLevel: 1 | 2;
  /** Pass `reload` itself: a field closes once its new value is read back. */
  onReload(): Promise<void>;
  onDelete(): void;
};

/** What is edited where it is read (028), by type: one of `isDirectItemType`. */
export function DirectPage(props: DirectPageProps): ReactNode {
  switch (props.item.type) {
    case "book":
    case "movie":
      return <WorkPage {...props} />;
    case "idea":
      return <IdeaPage {...props} />;
    case "music_artist":
    case "music_track":
      return <MusicReadView {...props} />;
    case "shopping":
      return <ShoppingReadView {...props} />;
    case "recipe":
      return <RecipeReadView {...props} />;
    default:
      return null;
  }
}

function WorkPage(props: DirectPageProps) {
  const tagSuggestions = useTagSuggestions(props.item);
  return <WorkReadView {...props} tagSuggestions={tagSuggestions} />;
}
